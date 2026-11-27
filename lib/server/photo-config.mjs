// Only a distinct browser key may be returned to public clients. REST keys remain private.
export function photoConfig(env){
 const key=typeof env.GOOGLE_MAPS_BROWSER_KEY==='string'?env.GOOGLE_MAPS_BROWSER_KEY.trim():'';
 const shared=key&&(key===env.GOOGLE_PLACES_API_KEY?.trim()||key===env.KAKAO_REST_API_KEY?.trim());
 const configured=!!key&&!shared;
 return {configured,browserKey:configured?key:null,reason:!key?'사진 표시용 웹 키를 연결해 주세요.':shared?'사진에는 서버 키와 분리된 웹사이트 제한 키를 연결해 주세요.':'웹 키 등록됨 · 사진은 Google Places UI Kit에서 조회해요.'};
}
