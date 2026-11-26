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
 return <section aria-label="Google Maps 식당 정보"><div ref={host}/>{error&&<p role="status">{error} <a href="https://console.cloud.google.com/apis/library" target="_blank" rel="noopener noreferrer">Google Cloud API 설정 열기</a></p>}</section>;
}
