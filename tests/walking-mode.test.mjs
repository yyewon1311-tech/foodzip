import test from 'node:test';import assert from 'node:assert/strict';
import {demoProfile,rankMenus,validateProfile} from '../lib/lunch-core.mjs';
const profile={...demoProfile(),isDemo:false,recommendationMode:'walking',budget:null};
const place=(id,meters,minutes=8)=>({id,name:id,googlePlaceId:id,walkMinutes:minutes,walkDistanceMeters:meters,walkEvidence:{verified:true},rating:2,userRatingCount:1,lunchOpen:false,menus:[]});
test('walking only accepts missing prices and sorts by actual route distance',()=>{
 assert.equal(validateProfile(profile).valid,true);
 const result=rankMenus([place('far',800,5),place('near',400,9)],profile);
 assert.deepEqual(result.eligible.map(p=>p.restaurant.id),['near','far']);assert.equal(result.pending.length,0);
});
test('walking maximum and missing route remain enforced without filling ten slots',()=>{
 const result=rankMenus([place('within',300),place('too-long',500,16),{...place('unknown',10),walkEvidence:{verified:false}}],profile);
 assert.equal(result.eligible.length,1);assert.equal(result.excluded[0].restaurant.id,'too-long');assert.equal(result.pending[0].restaurant.id,'unknown');
});
test('walking mode returns no more than thirty unique places and isolates demo records',()=>{
 const places=Array.from({length:34},(_,i)=>place(String(i),i*100));places.push({...place('demo',1),demo:true},place('0',1));
 const result=rankMenus(places,profile);assert.equal(result.eligible.length,30);assert.equal(result.allEligibleCount,34);assert.equal(result.pending[0].restaurant.id,'demo');
});
