export function walkingLabel(restaurant){
  if(!restaurant.walkEvidence?.verified||!Number.isFinite(restaurant.walkMinutes))return '도보 경로 미확인';
  const minutes=restaurant.walkMinutes<1?'1분 미만':`${Math.ceil(restaurant.walkMinutes)}분`;
  const meters=restaurant.walkDistanceMeters;
  const distance=Number.isFinite(meters)?(meters>=1000?`${(meters/1000).toFixed(1)}km`:`${Math.round(meters)}m`):null;
  return `도보 ${minutes}${distance?` · ${distance}`:''}`;
}
export function transitLabel(restaurant){
 if(!restaurant.transitEvidence?.verified||!Number.isFinite(restaurant.transitMinutes))return '대중교통 경로 미확인';
 const minutes=restaurant.transitMinutes<1?'1분 미만':`${Math.ceil(restaurant.transitMinutes)}분`;
 const meters=restaurant.transitDistanceMeters;
 const distance=Number.isFinite(meters)?(meters>=1000?`${(meters/1000).toFixed(1)}km`:`${Math.round(meters)}m`):null;
 return `대중교통 ${minutes}${distance?` · ${distance}`:''}`;
}
export function travelLabel(restaurant,mode='walk'){return mode==='traffic'?transitLabel(restaurant):walkingLabel(restaurant);}
