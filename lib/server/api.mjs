import { validateProfile } from '../lunch-core.mjs';
import { searchOrigins, searchRestaurants, fetchWalk, fetchTransit } from './kakao.mjs';
import { MENU_CATALOG } from './menu-catalog.mjs';
import { googleRestaurants, matchKakao } from './google.mjs';
import { photoConfig } from './photo-config.mjs';
import { validSchedule, saveSchedule, dispatchNotifications, sendPush, kstParts } from './notifications.mjs';
import { pushIdentity, verifyPushSubscription } from './push-identity.mjs';

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
function fail(message, code = 'INVALID_REQUEST', status = 400) { return json({ error: message, code }, status); }
function coordinates(value) {
  return value && typeof value.lat === 'number' && typeof value.lng === 'number'
    && Number.isFinite(value.lat) && Number.isFinite(value.lng)
    && value.lat >= 33 && value.lat <= 39.5 && value.lng >= 124 && value.lng <= 132;
}
function validSubscription(value) { return typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value); }
async function mapRoutes(values,task){
 const results=new Array(values.length);let cursor=0;
 await Promise.all(Array.from({length:Math.min(4,values.length)},async()=>{
  while(cursor<values.length){const index=cursor++;results[index]=await task(values[index]);}
 }));return results;
}
async function databaseReady(db) {
  if (!db) return false;
  try { await db.prepare('SELECT owner FROM profiles LIMIT 1').first(); return true; } catch { return false; }
}
async function schedulerReady(db, env, now) {
  if (!db || !env.SCHEDULER_SECRET) return false;
  try {
    const row = await db.prepare("SELECT value FROM integration_state WHERE name='scheduler_heartbeat'").first();
    const age = new Date(now).getTime() - new Date(row?.value).getTime();
    return Number.isFinite(age) && age >= 0 && age < 180000;
  } catch { return false; }
}
async function scheduleFor(db, owner) {
  if (!db || !owner) return null;
  const row = await db.prepare('SELECT * FROM schedules WHERE owner=?').bind(owner).first();
  return row ? { enabled: !!row.enabled, days: JSON.parse(row.days), time: row.time, timezone: 'Asia/Seoul', revision: row.revision, subscriptionId: row.subscription_id } : null;
}

/** @param {Request} request @param {Record<string, any>} env @param {{userId?:string|null,fetcher?:typeof fetch,now?:Date}} options */
export async function handleApi(request, env = {}, { userId = null, fetcher = fetch, now = new Date() } = {}) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '');
  const isDispatch = path === '/api/notifications/dispatch';
  const db = env.DB;
  const origin = env.PUBLIC_SITE_URL || url.origin;
  let body = {};
  try {
    if (request.method !== 'GET') {
      if (!isDispatch && request.headers.get('origin') !== url.origin) return fail('사이트 안에서 다시 시도해 주세요.', 'ORIGIN_REJECTED', 403);
      const text = await request.text();
      if (text.length > 16000) return fail('입력 내용이 너무 큽니다.', 'TOO_LARGE', 413);
      body = text ? JSON.parse(text) : {};
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('잘못된 입력입니다.');
      if (body.demo || body.isDemo || body.profile?.isDemo) return fail('데모는 실제 저장·푸시·예약에 연결되지 않습니다.', 'DEMO_ISOLATED', 409);
    }
    if (path === '/api/status' && request.method === 'GET') {
      const ready = await databaseReady(db);
      const pushConfigured = !!(env.ONESIGNAL_APP_ID && env.ONESIGNAL_REST_API_KEY && env.ONESIGNAL_IDENTITY_PRIVATE_KEY);
      const activeScheduler = ready && await schedulerReady(db, env, now);
      const schedule = ready ? await scheduleFor(db, userId) : null;
      return json({
        google:{configured:!!env.GOOGLE_PLACES_API_KEY,photos:photoConfig(env),reason:env.GOOGLE_PLACES_API_KEY?'식당 검색 키 등록됨 · 가게 사진은 별도 웹 키로 조회해요.':'Google Places 검색 키를 연결해 주세요.'},
        kakao: { configured: !!env.KAKAO_REST_API_KEY, connected: !!env.KAKAO_REST_API_KEY, verified: false, reason: env.KAKAO_REST_API_KEY ? '서버 키 등록됨 · 실시간 조회로 연결을 확인하세요.' : '서버의 KAKAO_REST_API_KEY 등록이 필요합니다.' },
        push: { connected: pushConfigured && ready, configured: pushConfigured, appId: env.ONESIGNAL_APP_ID || null,
          schedulerConnected: activeScheduler, enabled: schedule?.enabled ?? false, subscriptionId: schedule?.subscriptionId ?? null,
          reason: !pushConfigured ? '푸시 발송 서비스와 브라우저 권한 연결이 필요해요.' : !ready ? '알림 저장소를 준비 중이에요.' : !activeScheduler ? '정기 발송 스케줄러 연결이 필요해요. 테스트 푸시는 별도로 확인할 수 있어요.' : '발송 서비스 설정과 스케줄러 신호 확인됨 · 수신 권한을 확인하세요.' },
        reservation: { connected: false, reason: '공식 예약 제휴가 연결되지 않았어요. 실제 자동 예약은 제공되지 않습니다.' },
        database: { connected: ready }, user: { authenticated: !!userId }, schedule,
        menuEvidence: { connected: Object.keys(MENU_CATALOG).length > 0, reason: '식당별 메뉴 가격·점심 영업·음식 근거가 확인된 경우에만 추천합니다.' },
      });
    }
    if (isDispatch) {
      if (request.method !== 'POST') return fail('POST 요청이 필요합니다.', 'METHOD_NOT_ALLOWED', 405);
      if (!env.SCHEDULER_SECRET || request.headers.get('authorization') !== `Bearer ${env.SCHEDULER_SECRET}`) return fail('스케줄러 인증이 필요합니다.', 'UNAUTHORIZED', 401);
      if (!await databaseReady(db)) return fail('알림 저장소가 연결되지 않았어요.', 'DATABASE_NOT_READY', 503);
      return json(await dispatchNotifications(db, env, origin, now, fetcher));
    }
    // Public lookups use only this request's input; preferences stay in each browser.
    // Account-bound operations still require platform-authenticated identity.
    const publicLookup = request.method === 'POST' && ['/api/places','/api/recommend'].includes(path);
    if (!userId && !publicLookup) return fail('계정에 연결된 알림 기능은 로그인 후 이용해 주세요. 위치 검색과 식당 추천은 로그인 없이 이용할 수 있어요.', 'AUTH_REQUIRED', 401);

    if (path === '/api/push/identity' && request.method === 'GET') {
      if (!env.ONESIGNAL_IDENTITY_PRIVATE_KEY) return fail('푸시 사용자 인증 키 연결이 필요해요.', 'PUSH_IDENTITY_NOT_CONFIGURED', 503);
      return json(await pushIdentity(env, userId, now));
    }

    if (path === '/api/places' && request.method === 'POST') {
      if (typeof body.query !== 'string' || body.query.trim().length < 2 || body.query.length > 100) return fail('역명이나 주소를 두 글자 이상 입력해 주세요.');
      if (!env.KAKAO_REST_API_KEY) return fail('카카오 서버 키를 아직 연결하지 않았어요. 예시 체험은 바로 이용할 수 있어요.', 'KAKAO_NOT_CONFIGURED', 503);
      return json({ places: await searchOrigins(body.query.trim(), env.KAKAO_REST_API_KEY, fetcher) });
    }
    if (path === '/api/recommend' && request.method === 'POST') {
      const check = validateProfile(body.profile);
      if (!check.valid) return fail('내 조건을 먼저 확인해 주세요.', 'INVALID_PROFILE');
      if (!coordinates(body.origin)) return fail('국내 출발지를 선택해 주세요.', 'INVALID_ORIGIN');
      if (!env.KAKAO_REST_API_KEY) return fail('카카오 서버 키를 연결해야 주변 음식점을 조회할 수 있어요.', 'KAKAO_NOT_CONFIGURED', 503);
      // The Places API has no complete menu/ingredient/opening-hour evidence.
      // Keep these fields unknown unless supplied by a verified menu catalog.
      if(!env.GOOGLE_PLACES_API_KEY) return fail('구글 Places 검색 키 연결이 필요해요. 예시 체험은 키 없이 가능합니다.','GOOGLE_NOT_CONFIGURED',503);
      const mode=body.profile.travelMode==='traffic'?'traffic':'walk';
      const [google, kakao] = await Promise.all([googleRestaurants(body.origin,env.GOOGLE_PLACES_API_KEY,fetcher,{radiusMeters:mode==='traffic'?6000:2000,rankPreference:mode==='traffic'?'RELEVANCE':'DISTANCE'}),searchRestaurants(body.origin,env.KAKAO_REST_API_KEY,fetcher).catch(()=>[])]);
      const base=google.map(g=>{const match=matchKakao(g,kakao);return {...g,kakaoMatch:match,id:match?.id||`google:${g.id}`,menus:match?.menus||[{id:'unknown',name:'메뉴 정보 미확인',price:null,evidence:{verified:false}}],reservation:{kind:'unknown'}};});
      // Bound route calls per user action; never convert straight distance to walking time.
      const restaurants = await mapRoutes(base.slice(0, 30),async place => {
        const catalog = MENU_CATALOG[place.id];
        const restaurant = { ...place, ...(catalog || {}), demo: false };
        try {
          const route = await (mode==='traffic'?fetchTransit:fetchWalk)(body.origin, place, env.KAKAO_REST_API_KEY, fetcher);
          if(mode==='traffic'){
            restaurant.transitMinutes=route.minutes;restaurant.transitDistanceMeters=route.distanceMeters;
            restaurant.transitEvidence={verified:route.verified,source:route.source,checkedAt:route.checkedAt};
            restaurant.transitTransfers=route.transfers;restaurant.transitType=route.type;
          }else{
            restaurant.walkMinutes=route.minutes;restaurant.walkDistanceMeters=route.distanceMeters;
            restaurant.walkEvidence={verified:route.verified,source:route.source,checkedAt:route.checkedAt};
          }
        } catch {
          if(mode==='traffic'){
            restaurant.transitMinutes=null;restaurant.transitDistanceMeters=null;
            restaurant.transitEvidence={verified:false,source:'카카오 대중교통 조회 실패'};
          }else{
            restaurant.walkMinutes=null;restaurant.walkDistanceMeters=null;
            restaurant.walkEvidence={verified:false,source:'카카오 도보 조회 실패'};
          }
        }
        return restaurant;
      });
      return json({restaurants,travelMode:mode,notice:`최대 30곳을 조회해 음식 취향과 실제 ${mode==='traffic'?'대중교통':'도보'} 거리를 반영해요. 태그가 없으면 식당명으로 비교하며, 싫어하는 음식은 맨 아래에 표시해요.`,checkedAt:new Date(now).toISOString()});
    }

    if (path === '/api/reservations') {
      if (request.method === 'GET') return json({ reservations: [], connected: false });
      return fail('공식 예약 API 제휴가 연결되지 않았어요. 실제 예약 요청은 전송하지 않았습니다.', 'RESERVATION_NOT_CONNECTED', 503);
    }
    if(path==='/api/settings') return fail('개인 조건은 이 기기의 localStorage에만 저장합니다.','LOCAL_STORAGE_ONLY',409);
    if (!await databaseReady(db)) return fail('서버 저장소가 연결되지 않았어요. 이 기기의 설정 저장과 예시 체험은 이용할 수 있습니다.', 'DATABASE_NOT_READY', 503);
    if (path === '/api/settings' && request.method === 'GET') {
      const row = await db.prepare('SELECT profile FROM profiles WHERE owner=?').bind(userId).first();
      const schedule = await scheduleFor(db, userId);
      const profile = row ? JSON.parse(row.profile) : null;
      if (profile?.notification && schedule) profile.notification = { ...profile.notification, ...schedule };
      return json({ profile, schedule });
    }
    if (path === '/api/settings' && request.method === 'PUT') {
      const check = validateProfile(body.profile);
      if (!check.valid) return fail('조건을 확인해 주세요.', 'INVALID_PROFILE');
      const old = await scheduleFor(db, userId);
      const profile = structuredClone(body.profile);
      profile.isDemo = false;
      profile.notification.enabled = !!(old?.enabled && profile.notification.enabled);
      await db.prepare('INSERT INTO profiles(owner,profile,updated_at) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET profile=excluded.profile,updated_at=excluded.updated_at')
        .bind(userId, JSON.stringify(profile), new Date(now).toISOString()).run();
      // Updating the preference time replaces the existing schedule; no old job remains.
      const schedule = old ? await saveSchedule(db, userId, { ...profile.notification, subscriptionId: old.subscriptionId }, now) : null;
      return json({ persisted: true, profile, schedule });
    }
    if (path === '/api/notifications' && request.method === 'PUT') {
      if (!validSchedule(body)) return fail('요일과 알림 시각을 확인해 주세요.', 'INVALID_SCHEDULE');
      if (body.enabled) {
        if (!env.ONESIGNAL_APP_ID || !env.ONESIGNAL_REST_API_KEY) return fail('푸시 발송 서비스가 연결되지 않았어요.', 'PUSH_NOT_CONFIGURED', 503);
        if (!await schedulerReady(db, env, now)) return fail('정기 발송 스케줄러 연결이 필요해요.', 'SCHEDULER_NOT_CONNECTED', 503);
        if (body.permission !== 'granted' || !validSubscription(body.subscriptionId)) return fail('이 기기의 알림 권한과 구독 연결을 확인해 주세요.', 'PUSH_PERMISSION_REQUIRED');
        if (!env.ONESIGNAL_IDENTITY_PRIVATE_KEY) return fail('푸시 사용자 인증 연결이 필요해요.', 'PUSH_IDENTITY_NOT_CONFIGURED', 503);
        try { await verifyPushSubscription(env,body.subscriptionId,userId,fetcher); }
        catch { return fail('로그인 계정과 이 기기의 푸시 구독 연결을 다시 확인해 주세요.', 'SUBSCRIPTION_NOT_VERIFIED', 403); }
      }
      const schedule = await saveSchedule(db, userId, body, now);
      return json({ schedule: { enabled: !!schedule.enabled, time: schedule.time, days: JSON.parse(schedule.days), timezone: 'Asia/Seoul', revision: schedule.revision } });
    }
    if (path === '/api/notifications/test' && request.method === 'POST') {
      if (!validSubscription(body.subscriptionId)) return fail('이 기기의 알림 구독을 먼저 연결해 주세요.', 'SUBSCRIPTION_REQUIRED');
      if (!env.ONESIGNAL_APP_ID || !env.ONESIGNAL_REST_API_KEY) return fail('푸시 발송 서비스가 연결되지 않았어요.', 'PUSH_NOT_CONFIGURED', 503);
      if (!env.ONESIGNAL_IDENTITY_PRIVATE_KEY) return fail('푸시 사용자 인증 연결이 필요해요.', 'PUSH_IDENTITY_NOT_CONFIGURED', 503);
      try { await verifyPushSubscription(env,body.subscriptionId,userId,fetcher); }
      catch { return fail('로그인 계정과 이 기기의 푸시 구독 연결을 다시 확인해 주세요.', 'SUBSCRIPTION_NOT_VERIFIED', 403); }
      const marker = `push_test:${userId}`;
      const recent = await db.prepare('SELECT value FROM integration_state WHERE name=?').bind(marker).first();
      const previous = recent ? JSON.parse(recent.value) : null;
      const claimValue = JSON.stringify({ at: new Date(now).getTime(), key: previous?.status === 'checking' ? previous.key : crypto.randomUUID(), status: 'checking' });
      const claim = await db.prepare(`INSERT INTO integration_state(name,value) VALUES(?,?)
        ON CONFLICT(name) DO UPDATE SET value=excluded.value
        WHERE CAST(json_extract(integration_state.value,'$.at') AS INTEGER)<=? RETURNING value`)
        .bind(marker, claimValue, new Date(now).getTime()-60000).first();
      if (!claim) return fail('테스트 알림은 1분 후 다시 보낼 수 있어요.', 'RATE_LIMITED', 429);
      try {
        const result = await sendPush(env, { subscriptionId: body.subscriptionId, origin, day: kstParts(now).day, idempotencyKey: JSON.parse(claim.value).key, test: true }, fetcher);
        await db.prepare("UPDATE integration_state SET value=json_set(value,'$.status','accepted') WHERE name=? AND value=?").bind(marker, claim.value).run();
        return json({ accepted: true, providerId: result.id, message: '발송 서비스가 테스트 요청을 접수했어요. 기기 수신 여부를 확인해 주세요.' });
      } catch { return fail('테스트 발송을 확인하지 못했어요. 서비스 키·도메인·구독 상태를 확인해 주세요.', 'PUSH_FAILED', 502); }
    }
    return fail('요청한 기능을 찾지 못했어요.', 'NOT_FOUND', 404);
  } catch (error) {
    if (error instanceof SyntaxError) return fail('입력 형식을 확인해 주세요.');
    // No exception text or upstream credential-bearing payload reaches the client.
    if (['NOT_CONFIGURED', 'KAKAO_NOT_CONFIGURED'].includes(error.code)) return fail('카카오 서버 키를 연결해 주세요.', 'KAKAO_NOT_CONFIGURED', 503);
    if(error.code==='GOOGLE_UNAVAILABLE') return json({error:'구글 식당 조회를 확인하지 못했어요. API 사용 설정·결제·키 제한을 확인해 주세요.',code:error.code,httpStatus:error.httpStatus,reason:error.reason},502);
    return fail('조회에 실패했어요. 연결 상태를 확인한 뒤 다시 시도해 주세요.', 'UPSTREAM_UNAVAILABLE', 502);
  }
}
