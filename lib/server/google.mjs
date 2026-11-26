// Query fresh data only. Never persist Google reviews/ratings in browser storage.
export async function googleRestaurants(origin, key, fetcher=fetch) {
  if(!key) throw Object.assign(new Error('GOOGLE_NOT_CONFIGURED'),{code:'GOOGLE_NOT_CONFIGURED'});
  const response=await fetcher('https://places.googleapis.com/v1/places:searchNearby',{
    method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,
      'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.currentOpeningHours,places.googleMapsUri'},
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
    lunchOpen:p.currentOpeningHours?.openNow??null,googleMapsUri:p.googleMapsUri,source:'Google Maps',googlePlaceId:p.id}));
}
// Refuse automatic cross-provider matching when branches/names are ambiguous.
export function matchKakao(google, places) {
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·()㈜]/g,'');
  const matches=places.filter(p=>norm(p.name)===norm(google.name)&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)
    &&Math.hypot((p.lat-google.lat)*111000,(p.lng-google.lng)*88000)<120);
  return matches.length===1?matches[0]:null;
}
