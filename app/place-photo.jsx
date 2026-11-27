"use client";
import {useEffect,useRef,useState} from 'react';
import {loadGooglePlaces} from '../lib/google-places-loader.mjs';

export default function PlacePhoto({placeId,name,browserKey}){
 const root=useRef(null),host=useRef(null);
 const [visible,setVisible]=useState(false),[state,setState]=useState('waiting'),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:'180px'});
  if(root.current)observer.observe(root.current);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  if(!visible)return;let alive=true,widget;
  setState('loading');
  const timer=setTimeout(()=>{if(alive)setState('error');},18000);
  const onError=()=>{clearTimeout(timer);if(alive)setState('error');};
  const onLoad=()=>{clearTimeout(timer);if(alive)setState('loaded');};
  loadGooglePlaces(browserKey).then(()=>{
   if(!alive||!host.current)return;
   widget=document.createElement('gmp-place-details-compact');widget.setAttribute('orientation','vertical');
   widget.setAttribute('aria-label',`${name} Google Maps 사진`);
   const request=document.createElement('gmp-place-details-place-request');request.setAttribute('place',placeId);
   const media=document.createElement('gmp-place-media');media.setAttribute('lightbox-preferred','');
   widget.append(request,media,document.createElement('gmp-place-attribution'));
   widget.addEventListener('gmp-error',onError);widget.addEventListener('gmp-load',onLoad);
   host.current.replaceChildren(widget);
  }).catch(onError);
  return()=>{alive=false;clearTimeout(timer);widget?.removeEventListener('gmp-error',onError);widget?.removeEventListener('gmp-load',onLoad);host.current?.replaceChildren();};
 },[visible,placeId,name,browserKey,attempt]);
 return <section ref={root} className={`place-photo photo-${state}`} aria-label={`${name} 가게 사진`}>
  <div className="place-photo-host" ref={host} hidden={state==='error'}/>
  {state!=='loaded'&&<div className="photo-state"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 11h18c0 6-4 9-9 9s-9-3-9-9ZM7 4v3m5-4v4m5-3v3M8 21h8"/></svg><span role="status">{state==='error'?'사진을 불러오지 못했어요':state==='waiting'?'가게 사진':'가게 사진을 불러오고 있어요'}</span>{state==='error'&&<button onClick={()=>setAttempt(n=>n+1)}>사진 다시 보기</button>}</div>}
 </section>;
}
