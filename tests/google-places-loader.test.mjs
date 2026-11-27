import test from 'node:test';import assert from 'node:assert/strict';
async function loader(t,id){
 const previousWindow=globalThis.window,previousDocument=globalThis.document;
 const scripts=[];globalThis.window={};globalThis.document={head:{append:s=>scripts.push(s)},createElement:()=>({remove(){this.removed=true;}})};
 t.after(()=>{globalThis.window=previousWindow;globalThis.document=previousDocument;});
 const module=await import(`../lib/google-places-loader.mjs?test=${id}`);return {...module,scripts};
}
test('ten photo cards share one SDK script and one pending load',async t=>{
 const {loadGooglePlaces,scripts}=await loader(t,'shared');
 const calls=Array.from({length:10},()=>loadGooglePlaces('browser-public-key'));
 assert.equal(scripts.length,1);assert.ok(calls.every(call=>call===calls[0]));
 window.google={maps:{importLibrary:async name=>({name})}};window.__honbapMapsReady();
 const results=await Promise.all(calls);assert.equal(results[0].name,'places');
 await assert.rejects(()=>loadGooglePlaces('changed-browser-key'),/PHOTO_RELOAD_REQUIRED/);
});
test('SDK authentication failure rejects instead of leaving cards loading forever',async t=>{
 const {loadGooglePlaces,scripts}=await loader(t,'auth');
 const result=loadGooglePlaces('browser-public-key');const rejected=assert.rejects(result,/PHOTO_SDK_UNAVAILABLE/);
 window.gm_authFailure();await rejected;assert.equal(scripts[0].removed,true);
});
