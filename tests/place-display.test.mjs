import test from 'node:test';import assert from 'node:assert/strict';
import {walkingLabel,placePriceLabel} from '../lib/place-display.mjs';
test('actual walk distance is displayed independently of a missing menu price',()=>{
 assert.equal(walkingLabel({walkMinutes:12.1,walkDistanceMeters:965,walkEvidence:{verified:true}}),'도보 13분 · 965m');
 assert.equal(walkingLabel({walkMinutes:0.5,walkDistanceMeters:25,walkEvidence:{verified:true}}),'도보 1분 미만 · 25m');
 assert.equal(walkingLabel({walkMinutes:10,walkDistanceMeters:500,walkEvidence:{verified:false}}),'도보 경로 미확인');
});
test('place ranges preserve exclusive upper bounds and never manufacture menu prices',()=>{
 assert.equal(placePriceLabel({priceRange:{startPrice:{currencyCode:'KRW',units:'10000'},endPrice:{currencyCode:'KRW',units:'20000'}}}),'10,000원 이상 ~ 20,000원 미만');
 assert.equal(placePriceLabel({priceLevel:'PRICE_LEVEL_MODERATE'}),'보통');
 assert.equal(placePriceLabel({}),'구글에서 가격대 미제공');
});
