"use client";
import {useEffect,useRef,useState} from 'react';
import {loadGooglePlaces} from '../lib/google-places-loader.mjs';

function mapsLink(value,placeId,name){
 try{const url=new URL(value);if(url.protocol==='https:')return url.href;}catch{}
 return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name||'식당')}&query_place_id=${encodeURIComponent(placeId||'')}`;
}

/** Mount only inside the selected restaurant's dialog; Google renders reviews and attribution. */
export default function PlaceDetails({placeId,name,browserKey,googleMapsUri}){
 const host=useRef(null);
 const [state,setState]=useState(browserKey&&placeId?'loading':'missing'),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!browserKey||!placeId){setState('missing');return;}
  let alive=true,widget;
  setState('loading');
  const timer=setTimeout(()=>{if(alive)setState('error');},18000);
  const onError=()=>{clearTimeout(timer);if(alive)setState('error');};
  const onLoad=()=>{clearTimeout(timer);if(alive)setState('loaded');};
  loadGooglePlaces(browserKey).then(()=>{
   if(!alive||!host.current)return;
   widget=document.createElement('gmp-place-details');
   widget.setAttribute('aria-label',`${name||'식당'} Google Maps 별점과 리뷰`);
   Object.assign(widget.style,{display:'block',width:'100%',maxWidth:'400px',margin:'0 auto',border:'0',colorScheme:'light'});
   const request=document.createElement('gmp-place-details-place-request');request.setAttribute('place',placeId);
   widget.append(request);
   for(const tag of ['gmp-place-name','gmp-place-rating','gmp-place-reviews','gmp-place-attribution'])widget.append(document.createElement(tag));
   widget.addEventListener('gmp-error',onError);widget.addEventListener('gmp-load',onLoad);
   host.current.replaceChildren(widget);
  }).catch(error=>{clearTimeout(timer);if(alive)setState(error?.message==='PHOTO_RELOAD_REQUIRED'?'reload':'error');});
  return()=>{alive=false;clearTimeout(timer);widget?.removeEventListener('gmp-error',onError);widget?.removeEventListener('gmp-load',onLoad);host.current?.replaceChildren();};
 },[placeId,name,browserKey,attempt]);

 return <section className="place-details-section" aria-label={`${name||'식당'} 별점과 리뷰`}>
  <h3>별점 · 리뷰</h3>
  <p className="reviews-note">Google Maps에서 제공하는 리뷰를 보여드려요. 표시되는 리뷰 수는 가게와 제공 범위에 따라 달라요.</p>
  <div className="place-details-host" ref={host} hidden={['error','missing','reload'].includes(state)}/>
  {state==='loading'&&<p className="reviews-status" role="status">별점과 리뷰를 불러오고 있어요.</p>}
  {state==='missing'&&<p className="reviews-status" role="status">앱 안의 리뷰 표시가 아직 연결되지 않았어요. 아래 Google Maps에서 확인해 주세요.</p>}
  {state==='error'&&<div className="reviews-status" role="status"><p>리뷰를 불러오지 못했어요. Google Maps에서도 확인할 수 있어요.</p><button type="button" className="button secondary" onClick={()=>setAttempt(n=>n+1)}>리뷰 다시 보기</button></div>}
  {state==='reload'&&<p className="reviews-status" role="status">리뷰 연결 설정이 바뀌었어요. 페이지를 새로고침한 뒤 다시 열어주세요.</p>}
  <a className="button secondary full-width reviews-maps-link" href={mapsLink(googleMapsUri,placeId,name)} target="_blank" rel="noopener noreferrer">Google Maps에서 리뷰 더 보기</a>
 </section>;
}
