/** Cuisine labels come from provider metadata. Name matching affects ranking, not metadata tags. */
const normalize=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/[\s·_\-\/]/g,'');
const GOOGLE_CUISINES={
 korean_restaurant:'한식',japanese_restaurant:'일식',chinese_restaurant:'중식',
 italian_restaurant:'이탈리안',french_restaurant:'프랑스 요리',vietnamese_restaurant:'베트남 요리',
 thai_restaurant:'태국 요리',indian_restaurant:'인도 요리',mexican_restaurant:'멕시칸',
 ramen_restaurant:'라멘',sushi_restaurant:'초밥',pizza_restaurant:'피자',
 hamburger_restaurant:'햄버거',seafood_restaurant:'해산물',steak_house:'스테이크',
 barbecue_restaurant:'고기구이',vegan_restaurant:'비건',vegetarian_restaurant:'채식',
 sandwich_shop:'샌드위치',bakery:'베이커리',cafe:'카페',coffee_shop:'커피',
 breakfast_restaurant:'아침 식사',brunch_restaurant:'브런치',buffet_restaurant:'뷔페',
};
const GENERIC=new Set(['음식점','식당','음식','restaurant','food','pointofinterest','establishment','음식점기타']);
export function cuisineTags(restaurant={}){
 const result=[];
 const add=value=>{if(typeof value!=='string')return;const text=value.trim();if(text&&!GENERIC.has(normalize(text))&&!result.some(x=>normalize(x)===normalize(text)))result.push(text);};
 for(const type of [restaurant.primaryType,...(Array.isArray(restaurant.types)?restaurant.types:[])])add(GOOGLE_CUISINES[type]);
 const display=typeof restaurant.primaryTypeDisplayName==='string'?restaurant.primaryTypeDisplayName:restaurant.primaryTypeDisplayName?.text;
 add(display);
 const category=restaurant.kakaoMatch?.category||((restaurant.categoryEvidence?.verified===true||/kakao|카카오/i.test(restaurant.source||''))?restaurant.category:null);
 if(typeof category==='string')for(const part of category.split('>'))add(part);
 return result.slice(0,6);
}
const ALIASES={
 한식:['한식','한국음식','한국요리','korean'],일식:['일식','일본음식','일본요리','japanese'],
 중식:['중식','중국음식','중국요리','chinese'],양식:['양식','이탈리안','프랑스요리','스테이크','파스타','피자'],
 면요리:['면요리','국수','칼국수','냉면','라멘','우동','소바','파스타','쌀국수','짜장','짬뽕'],
 국밥:['국밥','순대국','설렁탕','곰탕'],초밥:['초밥','스시','sushi'],
 고기:['고기','고깃집','고기구이','숯불','갈비','삼겹','barbecue'],
 해산물:['해산물','해물','횟집','회전초밥','조개','seafood'],
 채식:['채식','비건','vegetarian','vegan'],카페:['카페','커피','cafe','coffee'],
};
function matchingEvidence(term,tags,name){
 const token=normalize(term);if(!token)return null;
 const aliases=(ALIASES[token]||[term]).map(normalize);
 const tag=tags.find(value=>aliases.some(alias=>normalize(value).includes(alias)));
 if(tag)return {term,source:'tag',matchedValue:tag};
 if(aliases.some(alias=>normalize(name).includes(alias)))return {term,source:'name',matchedValue:name};
 return null;
}
export function restaurantPreference(restaurant,profile){
 const tags=cuisineTags(restaurant);
 const liked=(profile.likes||[]).map(term=>matchingEvidence(term,tags,restaurant.name)).filter(Boolean);
 const disliked=(profile.excludes||[]).map(term=>matchingEvidence(term,tags,restaurant.name)).filter(Boolean);
 const evidence=disliked.length?disliked:liked;
 return {cuisineTags:tags,preference:disliked.length?'disliked':liked.length?'liked':'neutral',
  preferenceMatches:evidence.map(item=>item.term),preferenceEvidence:evidence};
}
