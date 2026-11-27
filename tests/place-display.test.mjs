import test from 'node:test';import assert from 'node:assert/strict';
import {walkingLabel,transitLabel} from '../lib/place-display.mjs';
test('actual walk distance is displayed independently of a missing menu price',()=>{
 assert.equal(walkingLabel({walkMinutes:12.1,walkDistanceMeters:965,walkEvidence:{verified:true}}),'도보 13분 · 965m');
 assert.equal(walkingLabel({walkMinutes:0.5,walkDistanceMeters:25,walkEvidence:{verified:true}}),'도보 1분 미만 · 25m');
 assert.equal(walkingLabel({walkMinutes:10,walkDistanceMeters:500,walkEvidence:{verified:false}}),'도보 경로 미확인');
});
test('transit label uses real transit distance and refuses an unverified estimate',()=>{
 assert.equal(transitLabel({transitMinutes:20.1,transitDistanceMeters:3200,transitEvidence:{verified:true}}),'대중교통 21분 · 3.2km');
 assert.equal(transitLabel({walkMinutes:20,walkDistanceMeters:3200,walkEvidence:{verified:true}}),'대중교통 경로 미확인');
});
