// Query fresh data only. Never persist Google reviews/ratings in browser storage.
export async function googleRestaurants(origin, key, fetcher=fetch) {
  if(!key) throw Object.assign(new Error('GOOGLE_NOT_CONFIGURED'),{code:'GOOGLE_NOT_CONFIGURED'});
  const response=await fetcher('https://places.googleapis.com/v1/places:searchNearby',{
    method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,
      'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.currentOpeningHours,places.googleMapsUri,places.priceRange,places.priceLevel,places.photos'},
    body:JSON.stringify({includedTypes:['restaurant'],maxResultCount:20,rankPreference:'DISTANCE',languageCode:'ko',locationRestriction:{circle:{center:{latitude:origin.lat,longitude:origin.lng},radius:2000}}}),
    signal:AbortSignal.timeout(10000),redirect:'manual'});
  if(!response.ok) {
    let body;try{body=await response.json();}catch{}
    const reason=(body?.error?.details||[]).map(d=>d.reason).find(r=>/^[A-Z_]+$/.test(r||''));
    throw Object.assign(new Error('GOOGLE_UNAVAILABLE'),{code:'GOOGLE_UNAVAILABLE',httpStatus:response.status,reason});
  }
  const data=await response.json();
  return (data.places||[]).map(p=>({id:p.id,name:p.displayName?.text||'',address:p.formattedAddress||'',
    lat:p.location?.latitude,lng:p.location?.longitude,rating:p.rating??null,userRatingCount:p.userRatingCount??null,
    lunchOpen:p.currentOpeningHours?.openNow??null,googleMapsUri:p.googleMapsUri,source:'Google Maps',googlePlaceId:p.id,
    priceRange:p.priceRange??null,priceLevel:p.priceLevel??null,
    photo:p.photos?.[0]?{name:p.photos[0].name,authors:(p.photos[0].authorAttributions||[]).map(a=>({name:a.displayName||'',uri:safeHttps(a.uri)}))}:null}));
}

function safeHttps(value){try{const url=new URL(value);return url.protocol==='https:'?url.href:null;}catch{return null;}}
export function validPhotoName(name){return typeof name==='string'&&name.length<1800&&/^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name);}
/** Resolve a fresh photo with the server key. Never expose the key or accept arbitrary fetch URLs. */
export async function googlePhoto(name,key,fetcher=fetch){
  if(!validPhotoName(name))throw Object.assign(new Error('INVALID_PHOTO'),{code:'INVALID_PHOTO'});
  if(!key)throw Object.assign(new Error('GOOGLE_NOT_CONFIGURED'),{code:'GOOGLE_NOT_CONFIGURED'});
  const result=await fetcher(`https://places.googleapis.com/v1/${name}/media?maxWidthPx=720&skipHttpRedirect=true`,{
    headers:{'X-Goog-Api-Key':key},redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!result.ok)throw Object.assign(new Error('PHOTO_UNAVAILABLE'),{code:'PHOTO_UNAVAILABLE'});
  const data=await result.json();let uri;try{uri=new URL(data.photoUri);}catch{}
  if(!uri||uri.protocol!=='https:'||!(uri.hostname==='googleusercontent.com'||uri.hostname.endsWith('.googleusercontent.com'))||uri.username||uri.password)
    throw Object.assign(new Error('PHOTO_UNAVAILABLE'),{code:'PHOTO_UNAVAILABLE'});
  const image=await fetcher(uri.href,{redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!image.ok||!image.headers.get('content-type')?.startsWith('image/'))throw Object.assign(new Error('PHOTO_UNAVAILABLE'),{code:'PHOTO_UNAVAILABLE'});
  return new Response(image.body,{headers:{'Content-Type':image.headers.get('content-type'),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
// Refuse automatic cross-provider matching when branches/names are ambiguous.
export function matchKakao(google, places) {
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·()㈜]/g,'');
  const matches=places.filter(p=>norm(p.name)===norm(google.name)&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)
    &&Math.hypot((p.lat-google.lat)*111000,(p.lng-google.lng)*88000)<120);
  return matches.length===1?matches[0]:null;
}
