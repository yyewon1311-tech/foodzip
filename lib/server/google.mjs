// Query fresh data only. Never persist Google reviews/ratings in browser storage.
// Text Search supports pagination; Nearby Search is limited to twenty results.
const GOOGLE_FIELDS='places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri,places.rating,places.userRatingCount,places.types,places.primaryType,places.primaryTypeDisplayName,nextPageToken';
export async function googleRestaurants(origin,key,fetcher=fetch,{radiusMeters=2000,rankPreference='DISTANCE'}={}){
  if(!key)throw Object.assign(new Error('GOOGLE_NOT_CONFIGURED'),{code:'GOOGLE_NOT_CONFIGURED'});
  if(!Number.isFinite(origin?.lat)||!Number.isFinite(origin?.lng)||origin.lat< -90||origin.lat>90||origin.lng< -180||origin.lng>180)
    throw Object.assign(new Error('GOOGLE_INVALID_ORIGIN'),{code:'GOOGLE_INVALID_ORIGIN'});
  const radius=Number.isFinite(radiusMeters)?Math.max(100,Math.min(10000,radiusMeters)):2000;
  const rank=rankPreference==='RELEVANCE'?'RELEVANCE':'DISTANCE';
  const common={textQuery:'음식점',includedType:'restaurant',strictTypeFiltering:true,rankPreference:rank,languageCode:'ko',locationBias:{circle:{center:{latitude:origin.lat,longitude:origin.lng},radius}}};
  const places=[],seen=new Set(),tokens=new Set();let pageToken;
  for(let page=0;page<3&&places.length<30;page++){
    const response=await fetcher('https://places.googleapis.com/v1/places:searchText',{
      method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':GOOGLE_FIELDS},
      body:JSON.stringify({...common,pageSize:Math.min(20,30-places.length),...(pageToken?{pageToken}:{})}),
      signal:AbortSignal.timeout(10000),redirect:'manual'});
    if(!response.ok){
      let body;try{body=await response.json();}catch{}
      const reason=(body?.error?.details||[]).map(d=>d.reason).find(r=>/^[A-Z_]+$/.test(r||''));
      throw Object.assign(new Error('GOOGLE_UNAVAILABLE'),{code:'GOOGLE_UNAVAILABLE',httpStatus:response.status,reason});
    }
    const data=await response.json();
    for(const p of Array.isArray(data.places)?data.places:[]){
      if(typeof p.id!=='string'||!p.id||seen.has(p.id))continue;seen.add(p.id);
      places.push({id:p.id,name:p.displayName?.text||'',address:p.formattedAddress||'',
        lat:p.location?.latitude,lng:p.location?.longitude,rating:p.rating??null,userRatingCount:p.userRatingCount??null,
        types:Array.isArray(p.types)?p.types.filter(t=>typeof t==='string'):[],primaryType:typeof p.primaryType==='string'?p.primaryType:null,
        primaryTypeDisplayName:typeof p.primaryTypeDisplayName?.text==='string'?p.primaryTypeDisplayName.text:null,
        lunchOpen:p.currentOpeningHours?.openNow??null,googleMapsUri:p.googleMapsUri,source:'Google Maps',googlePlaceId:p.id});
      if(places.length===30)break;
    }
    if(typeof data.nextPageToken!=='string'||!data.nextPageToken||tokens.has(data.nextPageToken))break;
    pageToken=data.nextPageToken;tokens.add(pageToken);
  }
  return places;
}

// Refuse automatic cross-provider matching when branches/names are ambiguous.
export function matchKakao(google, places) {
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s·()㈜]/g,'');
  const matches=places.filter(p=>norm(p.name)===norm(google.name)&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)
    &&Math.hypot((p.lat-google.lat)*111000,(p.lng-google.lng)*88000)<120);
  return matches.length===1?matches[0]:null;
}
