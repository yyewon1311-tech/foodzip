import test from 'node:test';import assert from 'node:assert/strict';
import {cuisineTags,restaurantPreference} from '../lib/cuisine.mjs';
import {demoProfile,rankMenus,validateProfile,kakaoDirections} from '../lib/lunch-core.mjs';
const profile=changes=>({...demoProfile(),isDemo:false,recommendationMode:'walking',likes:[],excludes:[],budget:null,...changes});
const place=(id,name,meters,extra={})=>({id,name,walkDistanceMeters:meters,walkMinutes:8,walkEvidence:{verified:true},...extra});
test('provider cuisine types and verified Kakao categories yield labels without inventing name tags',()=>{
 assert.deepEqual(cuisineTags({name:'국밥',types:['restaurant','food']}),[]);
 assert.deepEqual(cuisineTags({types:['restaurant','japanese_restaurant'],kakaoMatch:{category:'음식점 > 일식 > 초밥'}}),['일식','초밥']);
 assert.deepEqual(cuisineTags({category:'음식점 > 중식'}),[]);
 assert.deepEqual(cuisineTags({category:'음식점 > 중식',categoryEvidence:{verified:true}}),['중식']);
});
test('preferred cuisine is boosted, a disliked match moves last and dislike wins a conflict',()=>{
 const restaurants=[place('neutral','가까운 식당',40),place('liked','먼 초밥집',900,{types:['sushi_restaurant']}),place('conflict','국밥과 고수',20)];
 const result=rankMenus(restaurants,profile({likes:['초밥','국밥'],excludes:['고수']}));
 assert.deepEqual(result.eligible.map(c=>c.restaurant.id),['liked','neutral','conflict']);
 assert.equal(result.eligible[0].preference,'liked');assert.equal(result.eligible[0].preferenceEvidence[0].source,'tag');
 assert.equal(result.eligible[2].preference,'disliked');assert.match(result.eligible[2].reasons[0],/안 땡기는 맛집/);
 assert.equal(result.excluded.length,0);
});
test('restaurant names provide an explicit fallback when specific food tags are absent',()=>{
 const match=restaurantPreference({name:'서울 칼국수',types:['restaurant']},profile({likes:['면 요리']}));
 assert.equal(match.preference,'liked');assert.equal(match.preferenceEvidence[0].source,'name');assert.deepEqual(match.cuisineTags,[]);
 const result=rankMenus([place('r','서울 칼국수',100)],profile({likes:['면 요리']}));
 assert.match(result.eligible[0].reasons.join(' '),/식당명 기준/);
});
test('no food matches preserves measured route-distance order regardless of ratings or prices',()=>{
 const result=rankMenus([place('far','A',700,{rating:5}),place('near','B',200,{rating:1})],profile());
 assert.deepEqual(result.eligible.map(c=>c.restaurant.id),['near','far']);
});
test('transit selection uses transit time limit and measured transit distance, not walking values',()=>{
 const result=rankMenus([
  place('near-walk','A',10,{transitMinutes:40,transitDistanceMeters:8000,transitEvidence:{verified:true}}),
  place('near-transit','B',900,{transitMinutes:30,transitDistanceMeters:4000,transitEvidence:{verified:true}}),
  place('too-long','C',1,{transitMinutes:46,transitDistanceMeters:50,transitEvidence:{verified:true}}),
  place('unverified','D',1,{transitMinutes:3,transitDistanceMeters:10,transitEvidence:{verified:false}}),
 ],profile({travelMode:'traffic',maxWalkMinutes:null,maxTransitMinutes:45}));
 assert.deepEqual(result.eligible.map(c=>c.restaurant.id),['near-transit','near-walk']);
 assert.equal(result.excluded[0].restaurant.id,'too-long');assert.equal(result.pending[0].restaurant.id,'unverified');
});
test('old profiles get a 45-minute transit default and invalid limits remain invalid',()=>{
 const p=profile({travelMode:'traffic',maxWalkMinutes:null});delete p.maxTransitMinutes;
 assert.equal(validateProfile(p).valid,true);
 assert.equal(validateProfile({...p,maxTransitMinutes:null}).valid,false);
 assert.equal(validateProfile({...p,maxTransitMinutes:241}).valid,false);
 assert.equal(validateProfile({...p,travelMode:'car'}).valid,false);
});
test('car mode is no longer emitted by directions links',()=>{
 const origin=demoProfile().origin,destination={name:'식당',lat:37.56,lng:127.01};
 assert.match(kakaoDirections(origin,destination,'traffic'),/\/by\/traffic\//);
 assert.match(kakaoDirections(origin,destination,'car'),/\/by\/walk\//);
});
