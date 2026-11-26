"use client";
import {useEffect,useRef,useState} from 'react';
let sdk;
function load(key){
 if(!sdk) sdk=new Promise((resolve,reject)=>{
  if(window.google?.maps?.importLibrary)return resolve();
  window.__lunchMapsReady=resolve;
  const script=document.createElement('script');
  script.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&v=weekly&language=ko&loading=async&callback=__lunchMapsReady`;
  script.onerror=()=>{sdk=null;reject(Error('Google SDK 연결 실패'));}; document.head.append(script);
 });
 return sdk;
}
export default function GooglePlace({placeId,browserKey}){
 const host=useRef(null),[error,setError]=useState('');
 useEffect(()=>{let alive=true;load(browserKey).then(()=>window.google.maps.importLibrary('places')).then(()=>{
  if(!alive||!host.current)return;
  const detail=document.createElement('gmp-place-details');
  const req=document.createElement('gmp-place-details-place-request');req.setAttribute('place',placeId);
  detail.append(req);
  for(const tag of ['gmp-place-name','gmp-place-rating','gmp-place-opening-hours','gmp-place-reviews'])detail.append(document.createElement(tag));
  detail.addEventListener('gmp-error',()=>setError('구글 상세 카드가 연결되지 않았어요. Google Cloud에서 Places UI Kit API 활성화와 웹 키의 API·사이트 제한을 확인해 주세요. 식당 검색 API와는 별도 설정이에요.'));
  host.current.replaceChildren(detail);
 }).catch(()=>setError('구글 정보 연결이 필요해요.'));
 return()=>{alive=false;};},[placeId,browserKey]);
 return <section aria-label="Google Maps 식당 정보"><div ref={host}/>{error&&<p role="status">{error} <a href="https://console.cloud.google.com/apis/library/placewidgets.googleapis.com" target="_blank" rel="noopener noreferrer">Google Cloud API 설정 열기</a></p>}</section>;
}

/** Alternate official display path when REST has no photo metadata. */
export function GooglePhoto({placeId,browserKey}){
 const host=useRef(null),[state,setState]=useState('loading');
 useEffect(()=>{let alive=true;const timer=setTimeout(()=>{if(alive)setState('error');},15000);
  load(browserKey).then(()=>window.google.maps.importLibrary('places')).then(()=>{
   if(!alive||!host.current)return;
   const widget=document.createElement('gmp-place-details-compact');widget.setAttribute('orientation','vertical');
   const request=document.createElement('gmp-place-details-place-request');request.setAttribute('place',placeId);widget.append(request);
   widget.append(document.createElement('gmp-place-media'),document.createElement('gmp-place-attribution'));
   widget.addEventListener('gmp-error',()=>{clearTimeout(timer);if(alive)setState('error');});
   widget.addEventListener('gmp-load',()=>{clearTimeout(timer);if(alive)setState('loaded');});
   host.current.replaceChildren(widget);
  }).catch(()=>{clearTimeout(timer);if(alive)setState('error');});
  return()=>{alive=false;clearTimeout(timer);};
 },[placeId,browserKey]);
 return <div className="google-photo-widget"><div ref={host} hidden={state==='error'}/>{state==='loading'&&<p role="status">가게 사진을 불러오고 있어요</p>}{state==='error'&&<div className="photo-placeholder"><span>사진 연결이 필요해요</span><small>구글 사진 API 응답 없음 · 표시 서비스 연결 확인 필요</small><a href="https://console.cloud.google.com/apis/library/placewidgets.googleapis.com" target="_blank" rel="noopener noreferrer">Places UI Kit API 사용 설정</a></div>}</div>;
}
