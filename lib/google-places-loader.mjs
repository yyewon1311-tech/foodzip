let pending,loadedKey;
/** One SDK load for all cards. Google browser keys are public and must be website-restricted. */
export function loadGooglePlaces(key){
 if(loadedKey&&loadedKey!==key)return Promise.reject(new Error('PHOTO_RELOAD_REQUIRED'));
 if(pending)return pending;
 loadedKey=key;
 pending=new Promise((resolve,reject)=>{
  if(!key){reject(new Error('PHOTO_KEY_MISSING'));return;}
  if(window.google?.maps?.importLibrary){resolve(window.google.maps.importLibrary('places'));return;}
  const script=document.createElement('script');
  const cleanup=()=>{clearTimeout(timer);delete window.__honbapMapsReady;window.gm_authFailure=previousAuthFailure;};
  const fail=()=>{cleanup();script.remove();reject(new Error('PHOTO_SDK_UNAVAILABLE'));};
  const previousAuthFailure=window.gm_authFailure;
  const timer=setTimeout(fail,15000);
  window.gm_authFailure=fail;
  window.__honbapMapsReady=()=>{cleanup();resolve(window.google.maps.importLibrary('places'));};
  script.id='honbap-google-places-sdk';script.async=true;
  script.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&language=ko&loading=async&callback=__honbapMapsReady`;
  script.onerror=fail;document.head.append(script);
 }).catch(error=>{pending=null;loadedKey=null;throw error;});
 return pending;
}
