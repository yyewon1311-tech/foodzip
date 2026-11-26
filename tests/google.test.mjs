import test from 'node:test';import assert from 'node:assert/strict';
import {googleRestaurants,googlePhoto,matchKakao} from '../lib/server/google.mjs';
import {rankMenus,demoProfile,kakaoDirections} from '../lib/lunch-core.mjs';
import {DEMO_RESTAURANTS} from '../lib/demo-data.mjs';
test('Google requires a key before any request',async()=>{await assert.rejects(()=>googleRestaurants({lat:37,lng:127},''),/GOOGLE_NOT_CONFIGURED/);});
test('Google request asks for real ratings and hours, not fabricated menus',async()=>{
 const places=await googleRestaurants({lat:37.5,lng:127},'SECRET',async(url,opts)=>{assert.equal(opts.headers['X-Goog-Api-Key'],'SECRET');assert.ok(opts.headers['X-Goog-FieldMask'].includes('userRatingCount'));return Response.json({places:[{id:'g1',displayName:{text:'국밥'},location:{latitude:37.5,longitude:127},rating:4.5,userRatingCount:123,currentOpeningHours:{openNow:true}}]});});
 assert.equal(places[0].rating,4.5);assert.equal(places[0].lunchOpen,true);assert.equal(places[0].menus,undefined);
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
test('all three Kakao travel modes use explicit origin and destination',()=>{
 for(const mode of ['walk','traffic','car'])assert.ok(kakaoDirections(demoProfile().origin,DEMO_RESTAURANTS[0],mode).includes(`/by/${mode}/`));
});
test('Worker compatible redirect handling rejects a redirect without forwarding credentials',async()=>{
 let calls=0;
 await assert.rejects(()=>googleRestaurants({lat:37.5,lng:127},'test-key',async(url,options)=>{
  calls++;assert.equal(options.redirect,'manual');return new Response('',{status:302,headers:{location:'https://untrusted.invalid/'}});
 }),{code:'GOOGLE_UNAVAILABLE'});
 assert.equal(calls,1);
});
test('photos and place price ranges stay separate from menu evidence',async()=>{
 const [place]=await googleRestaurants({lat:37.5,lng:127},'secret',async(url,options)=>{
  assert.ok(options.headers['X-Goog-FieldMask'].includes('places.priceRange'));
  assert.ok(options.headers['X-Goog-FieldMask'].includes('places.photos'));
  return Response.json({places:[{id:'g1',priceRange:{startPrice:{currencyCode:'KRW',units:'10000'},endPrice:{currencyCode:'KRW',units:'20000'}},photos:[{name:'places/g1/photos/p1',authorAttributions:[{displayName:'사진가',uri:'https://maps.google.com/author'}]}]}]});
 });
 assert.equal(place.priceRange.startPrice.units,'10000');assert.equal(place.menus,undefined);assert.equal(place.photo.authors[0].name,'사진가');
});
test('photo proxy keeps credentials on the Google API and streams images without caching',async()=>{
 const calls=[];const response=await googlePhoto('places/g1/photos/p1','secret',async(url,options)=>{
  calls.push({url,options});
  if(calls.length===1)return Response.json({photoUri:'https://lh3.googleusercontent.com/photo'});
  assert.equal(options.headers,undefined);return new Response('image-bytes',{headers:{'content-type':'image/jpeg'}});
 });
 assert.equal(await response.text(),'image-bytes');assert.match(response.headers.get('cache-control'),/no-store/);
 assert.equal(calls[0].options.headers['X-Goog-Api-Key'],'secret');assert.ok(!calls[0].url.includes('secret'));
});
test('photo proxy rejects arbitrary resource names and unexpected image hosts',async()=>{
 let calls=0;for(const name of ['https://attacker.test','places/g1/photos/../../secrets','places/g1/photos/p1?key=secret']){
  await assert.rejects(()=>googlePhoto(name,'secret',async()=>{calls++;}),{code:'INVALID_PHOTO'});
 }assert.equal(calls,0);
 await assert.rejects(()=>googlePhoto('places/g1/photos/p1','secret',async()=>{calls++;return Response.json({photoUri:'https://attacker.test/image'});}),{code:'PHOTO_UNAVAILABLE'});
 assert.equal(calls,1);
});
