import test from 'node:test';import assert from 'node:assert/strict';
import {walkingLabel} from '../lib/place-display.mjs';
test('actual walk distance is displayed independently of a missing menu price',()=>{
 assert.equal(walkingLabel({walkMinutes:12.1,walkDistanceMeters:965,walkEvidence:{verified:true}}),'도보 13분 · 965m');
 assert.equal(walkingLabel({walkMinutes:0.5,walkDistanceMeters:25,walkEvidence:{verified:true}}),'도보 1분 미만 · 25m');
 assert.equal(walkingLabel({walkMinutes:10,walkDistanceMeters:500,walkEvidence:{verified:false}}),'도보 경로 미확인');
});
