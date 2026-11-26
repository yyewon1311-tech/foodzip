export function walkingLabel(restaurant){
  if(!restaurant.walkEvidence?.verified||!Number.isFinite(restaurant.walkMinutes))return '도보 경로 미확인';
  const minutes=restaurant.walkMinutes<1?'1분 미만':`${Math.ceil(restaurant.walkMinutes)}분`;
  const meters=restaurant.walkDistanceMeters;
  const distance=Number.isFinite(meters)?(meters>=1000?`${(meters/1000).toFixed(1)}km`:`${Math.round(meters)}m`):null;
  return `도보 ${minutes}${distance?` · ${distance}`:''}`;
}
