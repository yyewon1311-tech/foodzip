import test from 'node:test';import assert from 'node:assert/strict';
import {googleRestaurants,matchKakao} from '../lib/server/google.mjs';
import {rankMenus,demoProfile,kakaoDirections} from '../lib/lunch-core.mjs';
import {DEMO_RESTAURANTS} from '../lib/demo-data.mjs';
test('Google requires a key before any request',async()=>{await assert.rejects(()=>googleRestaurants({lat:37,lng:127},''),/GOOGLE_NOT_CONFIGURED/);});
test('Google restaurant search returns real rating and cuisine metadata without inventing menus',async()=>{
 const places=await googleRestaurants({lat:37.5,lng:127},'SECRET',async(url,opts)=>{
  assert.equal(new URL(url).pathname,'/v1/places:searchText');assert.equal(opts.headers['X-Goog-Api-Key'],'SECRET');
  const mask=opts.headers['X-Goog-FieldMask'];for(const field of ['location','rating','userRatingCount','types','primaryType','nextPageToken'])assert.ok(mask.includes(field));
  assert.ok(!mask.includes('photos'));assert.ok(!mask.includes('priceRange'));
  const request=JSON.parse(opts.body);assert.equal(request.textQuery,'음식점');assert.equal(request.pageSize,20);assert.equal(request.rankPreference,'DISTANCE');
  return Response.json({places:[{id:'g1',displayName:{text:'국밥'},location:{latitude:37.5,longitude:127},rating:4.5,userRatingCount:123,types:['korean_restaurant','restaurant'],primaryType:'korean_restaurant',primaryTypeDisplayName:{text:'한식당'},currentOpeningHours:{openNow:true}}]});
 });
 assert.equal(places[0].rating,4.5);assert.equal(places[0].userRatingCount,123);assert.equal(places[0].lunchOpen,true);assert.equal(places[0].menus,undefined);
 assert.deepEqual(places[0].types,['korean_restaurant','restaurant']);assert.equal(places[0].primaryTypeDisplayName,'한식당');
});

test('text search follows pagination with the same query and caps unique results at thirty',async()=>{
 const requests=[];
 const fixture=i=>({id:`g${i}`,displayName:{text:`식당 ${i}`},location:{latitude:37.5,longitude:127}});
 const places=await googleRestaurants({lat:37.5,lng:127},'SECRET',async(url,opts)=>{
  const body=JSON.parse(opts.body);requests.push(body);
  return Response.json(requests.length===1?{places:Array.from({length:20},(_,i)=>fixture(i)),nextPageToken:'page-two'}:{places:Array.from({length:12},(_,i)=>fixture(i+20)),nextPageToken:'unused'});
 },{radiusMeters:6000});
 assert.equal(places.length,30);assert.equal(requests.length,2);assert.equal(requests[0].pageSize,20);assert.equal(requests[1].pageSize,10);assert.equal(requests[1].pageToken,'page-two');
 assert.equal(requests[0].locationBias.circle.radius,6000);
 const {pageSize:one,...first}=requests[0],{pageSize:two,pageToken,...second}=requests[1];assert.deepEqual(first,second);
});

test('repeated pagination tokens stop rather than loop or duplicate restaurants',async()=>{
 let calls=0;
 const places=await googleRestaurants({lat:37.5,lng:127},'SECRET',async()=>{calls++;return Response.json({places:[{id:'same'}],nextPageToken:'repeated'});});
 assert.equal(calls,2);assert.equal(places.length,1);
});

test('transit discovery can request relevance ranking with a wider location bias',async()=>{
 await googleRestaurants({lat:37.5,lng:127},'SECRET',async(url,opts)=>{
  const body=JSON.parse(opts.body);assert.equal(body.rankPreference,'RELEVANCE');assert.equal(body.locationBias.circle.radius,6000);
  return Response.json({places:[]});
 },{radiusMeters:6000,rankPreference:'RELEVANCE'});
});
test('matching refuses unknown or ambiguous branches',()=>{
 const g={name:'국밥',lat:37.5,lng:127};const k={...g,id:'k'};
 assert.equal(matchKakao(g,[k]).id,'k');assert.equal(matchKakao(g,[k,{...k,id:'other'}]),null);assert.equal(matchKakao(g,[{...k,lat:38}]),null);
});
test('new maximum is ten without weakening menu filters',()=>{
 const fixtures=Array.from({length:12},(_,i)=>({...DEMO_RESTAURANTS[0],id:`demo-${i}`}));
 assert.equal(rankMenus(fixtures,demoProfile()).eligible.length,10);
});
test('low Google rating is a hard exclusion, unknown rating is pending',()=>{
 const r={...structuredClone(DEMO_RESTAURANTS[0]),googlePlaceId:'test',rating:3.9,userRatingCount:101};
 assert.equal(rankMenus([r],demoProfile()).excluded.length,1);r.rating=null;assert.equal(rankMenus([r],demoProfile()).pending.length,1);
});
test('walking and transit Kakao links use explicit origin and destination',()=>{
 for(const mode of ['walk','traffic'])assert.ok(kakaoDirections(demoProfile().origin,DEMO_RESTAURANTS[0],mode).includes(`/by/${mode}/`));
});
test('Worker compatible redirect handling rejects a redirect without forwarding credentials',async()=>{
 let calls=0;
 await assert.rejects(()=>googleRestaurants({lat:37.5,lng:127},'test-key',async(url,options)=>{
  calls++;assert.equal(options.redirect,'manual');return new Response('',{status:302,headers:{location:'https://untrusted.invalid/'}});
 }),{code:'GOOGLE_UNAVAILABLE'});
 assert.equal(calls,1);
});
