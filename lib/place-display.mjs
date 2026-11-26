export function walkingLabel(restaurant){
  if(!restaurant.walkEvidence?.verified||!Number.isFinite(restaurant.walkMinutes))return '도보 경로 미확인';
  const minutes=restaurant.walkMinutes<1?'1분 미만':`${Math.ceil(restaurant.walkMinutes)}분`;
  const meters=restaurant.walkDistanceMeters;
  const distance=Number.isFinite(meters)?(meters>=1000?`${(meters/1000).toFixed(1)}km`:`${Math.round(meters)}m`):null;
  return `도보 ${minutes}${distance?` · ${distance}`:''}`;
}
export function placePriceLabel(restaurant){
  const amount=value=>value?.currencyCode==='KRW'&&Number.isFinite(Number(value.units))
    ?Number(value.units)+(Number(value.nanos)||0)/1e9:null;
  const low=amount(restaurant.priceRange?.startPrice),high=amount(restaurant.priceRange?.endPrice);
  const won=n=>`${n.toLocaleString('ko-KR')}원`;
  if(low!==null&&high!==null)return `${won(low)} 이상 ~ ${won(high)} 미만`;
  if(low!==null)return `${won(low)} 이상`;
  if(high!==null)return `${won(high)} 미만`;
  return ({PRICE_LEVEL_FREE:'무료',PRICE_LEVEL_INEXPENSIVE:'저렴한 편',PRICE_LEVEL_MODERATE:'보통',PRICE_LEVEL_EXPENSIVE:'비싼 편',PRICE_LEVEL_VERY_EXPENSIVE:'매우 비싼 편'})[restaurant.priceLevel]||'구글에서 가격대 미제공';
}
