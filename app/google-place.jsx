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
  detail.addEventListener('gmp-error',()=>setError('구글 상세 정보 표시를 확인하지 못했어요. API 설정을 확인해 주세요.'));
  host.current.replaceChildren(detail);
 }).catch(()=>setError('구글 정보 연결이 필요해요.'));
 return()=>{alive=false;};},[placeId,browserKey]);
 return <section aria-label="Google Maps 식당 정보"><div ref={host}/>{error&&<p role="status">{error}</p>}</section>;
}
