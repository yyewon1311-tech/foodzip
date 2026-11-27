import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { handleApi } from '../lib/server/api.mjs';
import { demoProfile } from '../lib/lunch-core.mjs';
import { dispatchNotifications, saveSchedule, sendPush } from '../lib/server/notifications.mjs';
import { pushIdentity } from '../lib/server/push-identity.mjs';

function d1() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(n => n.endsWith('.sql'))) sqlite.exec(readFileSync(new URL(`../drizzle/${file}`, import.meta.url), 'utf8'));
  return { sqlite, prepare(sql) {
    let params = [];
    return { bind(...values) { params = values; return this; },
      async first() { return sqlite.prepare(sql).get(...params) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...params) }; },
      async run() { return { meta: sqlite.prepare(sql).run(...params) }; },
    };
  } };
}
const NOW = new Date('2026-11-26T02:40:00Z'); // Thursday 11:40 Korea
const subscriptionId = 'c0813333-6666-4444-8888-222222222222';
const secretEnv = { ONESIGNAL_APP_ID: 'test-app-id', ONESIGNAL_REST_API_KEY: 'TEST_ONLY_SECRET', ONESIGNAL_IDENTITY_PRIVATE_KEY:'TEST_ONLY_PRESENCE', SCHEDULER_SECRET: 'TEST_ONLY_SCHEDULER' };
const withIdentity = (fake,owner='owner')=>async(url,options)=>String(url).endsWith('/user/identity') ? Response.json({identity:{external_id:owner}}) : fake(url,options);
function request(path, method = 'GET', body) {
  return new Request(`https://lunch.test/api/${path}`, { method, headers: { origin: 'https://lunch.test', 'content-type': 'application/json' }, ...(method !== 'GET' ? { body: JSON.stringify(body ?? {}) } : {}) });
}
function realTestProfile() { return { ...demoProfile(), isDemo: false, notification: { ...demoProfile().notification, enabled: false } }; }
async function seededSchedule(db, extra = {}) {
  return saveSchedule(db, 'owner', { enabled: true, days: [1,2,3,4,5], time: '11:40', subscriptionId, ...extra }, NOW);
}
test('status never exposes secret values and does not pretend live booking exists', async () => {
  const response = await handleApi(request('status'), { ...secretEnv, DB: d1(), KAKAO_REST_API_KEY: 'SECRET_KAKAO' });
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.ok(!text.includes('TEST_ONLY_SECRET') && !text.includes('SECRET_KAKAO'));
  const data = JSON.parse(text);
  assert.equal(data.push.schedulerConnected, false);
  assert.equal(data.reservation.connected, false);
  assert.equal(data.kakao.verified, false);
});
test('real endpoints require authenticated owner and reject cross-origin changes', async () => {
  assert.equal((await handleApi(request('settings'), { DB: d1() })).status, 401);
  const req = new Request('https://lunch.test/api/settings', { method:'PUT', headers:{origin:'https://evil.test'}, body:'{}' });
  assert.equal((await handleApi(req, { DB: d1() }, {userId:'owner'})).status, 403);
});
test('public visitors can search an origin without signing in or saving a profile',async()=>{
 const db=d1();let calls=0;
 const response=await handleApi(request('places','POST',{query:'동대입구역'}),{DB:db,KAKAO_REST_API_KEY:'test-key'},
 {fetcher:async()=>{calls++;return Response.json({documents:[{id:'station',place_name:'동대입구역',x:'127.0053',y:'37.5591'}]});}});
 assert.equal(response.status,200);assert.equal((await response.json()).places[0].name,'동대입구역');assert.equal(calls,1);
 assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM profiles').get().n,0);
});
test('anonymous visitors can get walking recommendations while account endpoints stay protected',async()=>{
 const profile={...realTestProfile(),recommendationMode:'walking',budget:null};
 const response=await handleApi(request('recommend','POST',{profile,origin:profile.origin}),
 {GOOGLE_PLACES_API_KEY:'google',KAKAO_REST_API_KEY:'kakao'},
 {fetcher:async(url)=>{
  if(String(url).includes('places.googleapis.com'))return Response.json({places:[{id:'g1',displayName:{text:'식당'},location:{latitude:37.559,longitude:127.005}}]});
  if(String(url).includes('/category'))return Response.json({documents:[]});
  return Response.json({status:'OK',route:{properties:{totalTime:300,totalDistance:350}}});
 }});
 assert.equal(response.status,200);assert.equal((await response.json()).restaurants[0].walkDistanceMeters,350);
 for(const path of ['push/identity','notifications','reservations'])assert.equal((await handleApi(request(path))).status,401);
});
test('public lookups keep origin and coordinate validation',async()=>{
 const external=new Request('https://lunch.test/api/places',{method:'POST',headers:{origin:'https://elsewhere.test'},body:JSON.stringify({query:'서울역'})});
 assert.equal((await handleApi(external,{KAKAO_REST_API_KEY:'test'})).status,403);
 const response=await handleApi(request('recommend','POST',{profile:{...realTestProfile(),recommendationMode:'walking'},origin:{lat:91,lng:127}}));
 assert.equal(response.status,400);assert.equal((await response.json()).code,'INVALID_ORIGIN');
});
test('anonymous transit recommendations return actual public-traffic fields without walking estimates',async()=>{
 const profile={...realTestProfile(),recommendationMode:'walking',travelMode:'traffic',maxTransitMinutes:45};
 const paths=[];
 const response=await handleApi(request('recommend','POST',{profile,origin:profile.origin}),{GOOGLE_PLACES_API_KEY:'google',KAKAO_REST_API_KEY:'kakao'},
 {fetcher:async(url,options)=>{
  const parsed=new URL(url);paths.push(parsed.pathname);
  if(parsed.hostname==='places.googleapis.com')return Response.json({places:[{id:'g1',displayName:{text:'한식집'},location:{latitude:37.55,longitude:127.01},rating:4.3,types:['korean_restaurant']}]});
  if(parsed.pathname.includes('/category'))return Response.json({documents:[]});
  assert.equal(parsed.pathname,'/v2/routing/publictraffic');
  return Response.json({status:'OK',routes:[{properties:{type:'BUS',totalTime:1200,totalDistance:3200,transfers:1}}]});
 }});
 assert.equal(response.status,200);const data=await response.json();const r=data.restaurants[0];
 assert.equal(data.travelMode,'traffic');assert.equal(r.transitMinutes,20);assert.equal(r.transitDistanceMeters,3200);assert.equal(r.transitTransfers,1);assert.equal(r.transitEvidence.verified,true);
 assert.equal(r.walkMinutes,undefined);assert.ok(!paths.includes('/v2/routing/walk'));
});
test('demo profile cannot mutate live settings, notifications or reservations', async () => {
  const db = d1();
  for (const [path,method] of [['settings','PUT'],['notifications','PUT'],['notifications/test','POST'],['reservations','POST']]) {
    const res = await handleApi(request(path,method,{profile:demoProfile(),isDemo:true}), {DB:db,...secretEnv},{userId:'owner'});
    assert.equal(res.status,409);
  }
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM profiles').get().n,0);
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM schedules').get().n,0);
});
test('personal preferences are not written to server storage',async()=>{const db=d1();const response=await handleApi(request('settings','PUT',{profile:realTestProfile()}),{DB:db},{userId:'owner'});assert.equal(response.status,409);assert.equal((await response.json()).code,'LOCAL_STORAGE_ONLY');assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM profiles').get().n,0);});
test('place lookup without key is explicit and never sends an upstream request', async () => {
  let calls = 0;
  const res = await handleApi(request('places','POST',{query:'동대입구역'}),{},{userId:'owner',fetcher:async()=>{calls++;}});
  assert.equal(res.status,503); assert.equal(calls,0);
});
test('Google coordinates can request an actual Kakao walk without an exact name match',async()=>{
 let walks=0;
 const response=await handleApi(request('recommend','POST',{profile:realTestProfile(),origin:demoProfile().origin}),
 {GOOGLE_PLACES_API_KEY:'google',GOOGLE_MAPS_BROWSER_KEY:'browser',KAKAO_REST_API_KEY:'kakao'},
 {userId:'owner',fetcher:async(url,options)=>{
  const u=new URL(url);
  if(u.hostname==='places.googleapis.com')return Response.json({places:[{id:'g1',displayName:{text:'다른 표기의 식당'},location:{latitude:37.558,longitude:127.006}}]});
  if(u.pathname.includes('/category'))return Response.json({documents:[]});
  assert.equal(u.pathname,'/v2/routing/walk');assert.equal(u.searchParams.get('end_y'),'37.558');walks++;
  return Response.json({status:'OK',route:{properties:{totalTime:600,totalDistance:740}}});
 }});
 assert.equal(response.status,200);const {restaurants}=await response.json();assert.equal(walks,1);
 assert.equal(restaurants[0].walkMinutes,10);assert.equal(restaurants[0].walkDistanceMeters,740);
 assert.equal(restaurants[0].menus[0].price,null);assert.equal(restaurants[0].kakaoMatch,null);
});

test('booking without an approved partner cannot submit or confirm', async () => {
  const res = await handleApi(request('reservations','POST',{restaurantId:'real-place'}),{}, {userId:'owner'});
  assert.equal(res.status,503);
  assert.equal((await res.json()).code,'RESERVATION_NOT_CONNECTED');
});
test('notification activation requires a real scheduler heartbeat and permission', async () => {
  const db=d1(); const env={DB:db,...secretEnv};
  const body={enabled:true,days:[1,2,3,4,5],time:'11:40',subscriptionId,permission:'granted'};
  let res=await handleApi(request('notifications','PUT',body),env,{userId:'owner',now:NOW});
  assert.equal((await res.json()).code,'SCHEDULER_NOT_CONNECTED');
  await dispatchNotifications(db,env,'https://lunch.test',NOW,async()=>{throw new Error('should not send');});
  res=await handleApi(request('notifications','PUT',{...body,permission:'denied'}),env,{userId:'owner',now:NOW});
  assert.equal((await res.json()).code,'PUSH_PERMISSION_REQUIRED');
  res=await handleApi(request('notifications','PUT',body),env,{userId:'owner',now:NOW,fetcher:withIdentity(async()=>Response.json({}))});
  assert.equal(res.status,200);
});
test('Korea due time, duplicate dispatch and schedule edits send only once that day', async () => {
  const db=d1(); await seededSchedule(db);
  let sends=0; const outgoing=[];
  const fake=withIdentity(async(url,options)=>{sends++; outgoing.push(JSON.parse(options.body)); return Response.json({id:'provider-1'});});
  await dispatchNotifications(db,secretEnv,'https://lunch.test',new Date('2026-11-26T02:39:00Z'),fake);
  assert.equal(sends,0);
  await dispatchNotifications(db,secretEnv,'https://lunch.test',NOW,fake);
  await dispatchNotifications(db,secretEnv,'https://lunch.test',NOW,fake);
  assert.equal(sends,1);
  assert.equal(outgoing[0].url,'https://lunch.test/?from=notification&date=2026-11-26');
  await seededSchedule(db,{time:'12:00'});
  assert.equal(db.sqlite.prepare('SELECT count(*) AS n FROM schedules').get().n,1);
  await dispatchNotifications(db,secretEnv,'https://lunch.test',new Date('2026-11-26T03:00:00Z'),fake);
  assert.equal(sends,1);
});
test('lost provider response retries the existing idempotency key', async () => {
  const db=d1(); await seededSchedule(db);
  const keys=[]; let attempts=0;
  const fake=withIdentity(async(url,options)=>{keys.push(JSON.parse(options.body).idempotency_key); if(attempts++===0) throw new Error('lost response'); return Response.json({id:'provider-existing'});});
  const first=await dispatchNotifications(db,secretEnv,'https://lunch.test',NOW,fake);
  assert.equal(first.checking,1);
  await dispatchNotifications(db,secretEnv,'https://lunch.test',new Date('2026-11-26T02:41:01Z'),fake);
  assert.equal(keys.length,2); assert.equal(keys[0],keys[1]);
  assert.equal(db.sqlite.prepare('SELECT status FROM deliveries').get().status,'accepted');
});
test('turning notifications off cancels unresolved old attempts', async () => {
  const db=d1(); await seededSchedule(db);
  await dispatchNotifications(db,secretEnv,'https://lunch.test',NOW,withIdentity(async()=>{throw new Error('timeout');}));
  await seededSchedule(db,{enabled:false});
  let sends=0;
  await dispatchNotifications(db,secretEnv,'https://lunch.test',new Date('2026-11-26T02:42:00Z'),async()=>{sends++; return Response.json({id:'unwanted'});});
  assert.equal(sends,0);
  assert.equal(db.sqlite.prepare('SELECT status FROM deliveries').get().status,'cancelled');
});
test('a disabled schedule accepts no weekdays and replaces the active schedule', async()=>{
  const db=d1(); await seededSchedule(db);
  const res=await handleApi(request('notifications','PUT',{enabled:false,days:[],time:'11:40'}),{DB:db,...secretEnv},{userId:'owner',now:NOW});
  assert.equal(res.status,200);
  assert.equal(db.sqlite.prepare('SELECT enabled FROM schedules').get().enabled,0);
});
test('retiming an uncertain send waits for the new time and keeps provider idempotency',async()=>{
  const db=d1(); await seededSchedule(db); const keys=[];
  const fake=withIdentity(async(url,opts)=>{keys.push(JSON.parse(opts.body).idempotency_key); if(keys.length===1) throw Error('lost'); return Response.json({id:'same-logical-push'});});
  await dispatchNotifications(db,secretEnv,'https://lunch.test',NOW,fake);
  await seededSchedule(db,{time:'12:00'});
  await dispatchNotifications(db,secretEnv,'https://lunch.test',new Date('2026-11-26T02:42:00Z'),fake);
  assert.equal(keys.length,1);
  await dispatchNotifications(db,secretEnv,'https://lunch.test',new Date('2026-11-26T03:00:00Z'),fake);
  assert.equal(keys.length,2); assert.equal(keys[0],keys[1]);
});
test('concurrent test notification clicks claim a single provider request',async()=>{
  const db=d1();let sends=0;
  const options={userId:'owner',now:NOW,fetcher:withIdentity(async()=>{sends++;return Response.json({id:'one-test'});})};
  const responses=await Promise.all([1,2].map(()=>handleApi(request('notifications/test','POST',{subscriptionId}),{DB:db,...secretEnv},options)));
  assert.equal(sends,1);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,429]);
});
test('a 200 response without provider message ID is never reported as accepted', async () => {
  await assert.rejects(()=>sendPush(secretEnv,{subscriptionId,origin:'https://lunch.test',day:'2026-11-26',idempotencyKey:crypto.randomUUID()},async()=>Response.json({id:'',errors:['No recipients']})),/NO_SUBSCRIBERS/);
});
test('scheduler endpoint requires its own secret even for a signed-in user', async () => {
  const res=await handleApi(request('notifications/dispatch','POST'),{DB:d1(),...secretEnv},{userId:'owner'});
  assert.equal(res.status,401);
});
test('a subscription owned by another login cannot be activated or sent a test',async()=>{
  const db=d1(); await dispatchNotifications(db,secretEnv,'https://lunch.test',NOW);
  const options={userId:'owner',now:NOW,fetcher:withIdentity(async()=>{throw Error('must not send');},'someone-else')};
  const input={enabled:true,days:[4],time:'11:40',subscriptionId,permission:'granted'};
  for(const [path,method] of [['notifications','PUT'],['notifications/test','POST']]){
    const response=await handleApi(request(path,method,input),{DB:db,...secretEnv},options);
    assert.equal(response.status,403);
  }
});
test('OneSignal identity JWT is signed for exactly the authenticated account',async()=>{
  const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const pkcs8=await crypto.subtle.exportKey('pkcs8',keys.privateKey);
  const pem=`-----BEGIN PRIVATE KEY-----\n${Buffer.from(pkcs8).toString('base64')}\n-----END PRIVATE KEY-----`;
  const result=await pushIdentity({...secretEnv,ONESIGNAL_IDENTITY_PRIVATE_KEY:pem},'owner',NOW);
  const [header,payload,signature]=result.jwt.split('.');
  const claims=JSON.parse(Buffer.from(payload,'base64url'));
  assert.deepEqual(claims.identity,{external_id:'owner'});
  assert.equal(claims.iss,'test-app-id');
  assert.equal(claims.exp,Math.floor(NOW.getTime()/1000)+1800);
  assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},keys.publicKey,Buffer.from(signature,'base64url'),new TextEncoder().encode(`${header}.${payload}`)),true);
});
