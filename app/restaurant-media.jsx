"use client";
import {useState} from 'react';
import {placePriceLabel} from '../lib/place-display.mjs';
import {GooglePhoto} from './google-place';

export function RestaurantPhoto({restaurant,browserKey}){
 const [failed,setFailed]=useState(false);
 const photo=restaurant.photo;
 return <figure className="restaurant-photo">
  {photo?.name&&!failed?<><img src={`/api/place-photo?name=${encodeURIComponent(photo.name)}`} alt={`${restaurant.name} 가게 사진`} loading="lazy" onError={()=>setFailed(true)}/><figcaption><span translate="no" className="google-attribution">Google Maps</span>{photo.authors?.map((author,i)=>author.uri?<a key={i} href={author.uri} target="_blank" rel="noopener noreferrer">사진: {author.name}</a>:<span key={i}>사진: {author.name}</span>)}</figcaption></>:restaurant.googlePlaceId&&browserKey?<GooglePhoto placeId={restaurant.googlePlaceId} browserKey={browserKey}/>:<div className="photo-placeholder"><span>가게 사진</span><small>{restaurant.demo?'데모 · 가상 식당':failed?'사진을 불러오지 못했어요':'지도 API에서 사진을 제공하지 않았어요'}</small></div>}
 </figure>;
}
export function GoogleSummary({restaurant}){
 if(!restaurant.googlePlaceId)return null;
 return <section className="google-summary" aria-label="Google Maps 가게 정보">
  <div className="google-summary-heading"><span translate="no" className="google-attribution">Google Maps</span><span>{restaurant.lunchOpen===true?'현재 영업 중':restaurant.lunchOpen===false?'현재 영업 종료':'영업 상태 미제공'}</span></div>
  <p className="google-rating">★ {Number.isFinite(restaurant.rating)?restaurant.rating.toFixed(1):'평점 미제공'} <span>평가 {Number.isFinite(restaurant.userRatingCount)?restaurant.userRatingCount.toLocaleString('ko-KR'):'미확인'}개</span></p>
  <p className="place-price"><span>가게 가격대</span><strong>{placePriceLabel(restaurant)}</strong></p>
  <small>가게 전체의 가격대예요. 메뉴 1개 가격·예산 충족 여부는 별도 확인이 필요해요.</small>
  {restaurant.googleMapsUri&&<a href={restaurant.googleMapsUri} target="_blank" rel="noopener noreferrer">구글에서 메뉴·사진 확인</a>}
 </section>;
}
