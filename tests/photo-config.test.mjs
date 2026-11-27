import test from 'node:test';import assert from 'node:assert/strict';
import {photoConfig} from '../lib/server/photo-config.mjs';
import {handleApi} from '../lib/server/api.mjs';
test('a server key reused as browser key is never exposed',async()=>{
 for(const shared of ['server-google','server-kakao']){
  const env={GOOGLE_PLACES_API_KEY:'server-google',KAKAO_REST_API_KEY:'server-kakao',GOOGLE_MAPS_BROWSER_KEY:shared};
  const response=await handleApi(new Request('https://lunch.test/api/status'),env);const text=await response.text();
  assert.ok(!text.includes('server-google'));assert.ok(!text.includes('server-kakao'));
  assert.equal(JSON.parse(text).google.photos.browserKey,null);
 }
});
test('only a separate browser key is published in photo configuration',()=>{
 const config=photoConfig({GOOGLE_PLACES_API_KEY:'private-rest',GOOGLE_MAPS_BROWSER_KEY:'website-public'});
 assert.equal(config.configured,true);assert.equal(config.browserKey,'website-public');assert.equal(photoConfig({}).configured,false);
});
