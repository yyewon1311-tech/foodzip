import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProfile, demoProfile, validateProfile, rankMenus, kakaoDirections, kstDate, nextLunch, simulateReservation } from '../lib/lunch-core.mjs';
import { DEMO_RESTAURANTS } from '../lib/demo-data.mjs';

const clone = (value) => structuredClone(value);

test('demo and personal profiles never share arrays, saved origins or enabled alarms', () => {
  const personal = emptyProfile();
  const demo = demoProfile();
  demo.likes.push('만두');
  demo.notification.days.push(0);
  assert.deepEqual(personal.likes, []);
  assert.deepEqual(personal.excludes, []);
  assert.equal(personal.origin, null);
  assert.equal(personal.notification.enabled, false);
  assert.deepEqual(personal.notification.days, []);
  assert.equal(personal.notification.time, '');
  assert.equal(personal.maxWalkMinutes, null);
  assert.equal(personal.budget, null);
  assert.equal(demo.notification.enabled, false);
  assert.equal(personal.isDemo, false);
  assert.equal(demo.isDemo, true);
});

test('profiles can save a station name before a provider resolves coordinates', () => {
  const profile = { ...emptyProfile(), maxWalkMinutes: 20, budget: 12000, originMode: 'fixed', origin: { name: '사용자가 지정한 역', lat: null, lng: null } };
  assert.equal(validateProfile(profile).valid, true);
  assert.equal(validateProfile({ ...profile, origin: { name: '' } }).valid, false);
  assert.equal(validateProfile({ ...profile, origin: { name: '역', lat: 91, lng: 127 } }).valid, false);
});

test('example values are populated only by explicitly choosing the demo profile', () => {
  const personal = emptyProfile();
  assert.equal(validateProfile(personal).valid, false);
  assert.equal(personal.notification.enabled, false);
  assert.equal(nextLunch(personal.notification), null);
  const demo = demoProfile();
  assert.equal(demo.maxWalkMinutes, 15);
  assert.equal(demo.budget, 15000);
  assert.deepEqual(demo.notification.days, [1, 2, 3, 4, 5]);
  assert.equal(demo.notification.time, '11:40');
  assert.equal(demo.notification.enabled, false);
  assert.equal(validateProfile(demo).valid, true);
});

test('a personal profile can save without an alarm schedule after entering walking limit and budget', () => {
  const personal = { ...emptyProfile(), maxWalkMinutes: 10, budget: 12000 };
  assert.equal(validateProfile(personal).valid, true);
  assert.equal(nextLunch(personal.notification), null);
  personal.notification.enabled = true;
  assert.equal(validateProfile(personal).valid, false);
});

test('invalid budget, time, weekday and enabled schedules are rejected', () => {
  const profile = emptyProfile();
  profile.budget = -1;
  profile.maxWalkMinutes = 0;
  profile.notification = { enabled: true, days: [], time: '25:70', timezone: 'UTC' };
  const result = validateProfile(profile);
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 5);
});

test('strict demo produces exactly three unique restaurants with api, link and unknown booking states', () => {
  const result = rankMenus(DEMO_RESTAURANTS, demoProfile());
  assert.equal(result.eligible.length, 3);
  assert.equal(new Set(result.eligible.map((candidate) => candidate.restaurant.id)).size, 3);
  assert.deepEqual(result.eligible.map((candidate) => candidate.restaurant.reservation.kind), ['api', 'link', 'unknown']);
  assert.ok(result.eligible.every((candidate) => candidate.menu.price <= 15000 && candidate.restaurant.walkMinutes <= 15));
  assert.ok(result.eligible.every((candidate) => candidate.issues.length === 0));
});

test('a restaurant with an excluded menu remains recommendable through a different valid menu', () => {
  const result = rankMenus([DEMO_RESTAURANTS[0]], demoProfile());
  assert.equal(result.eligible.length, 1);
  assert.equal(result.eligible[0].menu.id, 'sodam-clear');
  assert.equal(result.excluded.length, 0);
});

test('budget, walking time and lunch closure are hard exclusions', () => {
  const result = rankMenus(DEMO_RESTAURANTS, demoProfile());
  assert.deepEqual(result.excluded.map((candidate) => candidate.restaurant.id).sort(), ['demo-closed', 'demo-expensive', 'demo-far']);
});

test('unknown subjective trait, price, route or opening hours never qualify as verified recommendations', () => {
  const result = rankMenus(DEMO_RESTAURANTS, demoProfile());
  const ids = result.pending.map((candidate) => candidate.restaurant.id);
  assert.ok(ids.includes('demo-evidence-unknown'));
  assert.ok(ids.includes('demo-price-unknown'));
  assert.ok(ids.includes('demo-walk-unknown'));
  assert.ok(ids.includes('demo-hours-unknown'));
  assert.match(result.pending.find((candidate) => candidate.restaurant.id === 'demo-evidence-unknown').issues.join(' '), /근거 부족/);
});

test('a fake or unverified walking estimate cannot be used as an actual route duration', () => {
  const place = clone(DEMO_RESTAURANTS[0]);
  place.walkMinutes = 2;
  place.walkEvidence = { verified: false, source: '직선거리에서 계산한 추정값' };
  assert.equal(rankMenus([place], demoProfile()).eligible.length, 0);
  assert.match(rankMenus([place], demoProfile()).pending[0].issues.join(' '), /도보 경로/);
});

test('known subjective allow verdict also requires a source and quoted evidence', () => {
  const place = clone(DEMO_RESTAURANTS[1]);
  place.menus[0].traitEvidence['기름진 음식'] = { verdict: 'allow', quote: '', source: '' };
  const result = rankMenus([place], demoProfile());
  assert.equal(result.eligible.length, 0);
  assert.equal(result.pending.length, 1);
});

test('filter does not weaken constraints to fill three cards', () => {
  const profile = demoProfile();
  profile.budget = 10000;
  const result = rankMenus(DEMO_RESTAURANTS, profile);
  assert.equal(result.eligible.length, 1);
  assert.equal(result.eligible[0].restaurant.id, 'demo-ongi');
});

test('same restaurant returned twice does not occupy multiple recommendation slots', () => {
  const result = rankMenus([DEMO_RESTAURANTS[0], clone(DEMO_RESTAURANTS[0])], demoProfile());
  assert.equal(result.eligible.length, 1);
});

test('real profiles cannot show fictional fixture places as actual verified recommendations', () => {
  const result = rankMenus(DEMO_RESTAURANTS, { ...demoProfile(), isDemo: false });
  assert.equal(result.eligible.length, 0);
  assert.ok(result.pending.some((candidate) => candidate.issues.some((issue) => issue.includes('데모 식당'))));
});

test('ordinary ingredient exclusions allow verified alternatives and hold incomplete ingredient lists', () => {
  const profile = { ...demoProfile(), excludes: ['고수'] };
  const place = clone(DEMO_RESTAURANTS[1]);
  assert.equal(rankMenus([place], profile).eligible.length, 1);
  place.menus[0].ingredientsComplete = false;
  assert.equal(rankMenus([place], profile).pending.length, 1);
  place.menus[0].ingredients.push('고수');
  assert.equal(rankMenus([place], profile).excluded.length, 1);
});

test('known exclusion is applied before food preference and high rating', () => {
  const place = clone(DEMO_RESTAURANTS[0]);
  place.rating = 5;
  place.menus = [place.menus[0]];
  const result = rankMenus([place], demoProfile());
  assert.equal(result.eligible.length, 0);
  assert.equal(result.excluded.length, 1);
});

test('missing menus are visibly pending rather than a fabricated menu price', () => {
  const place = { ...clone(DEMO_RESTAURANTS[0]), menus: [] };
  const result = rankMenus([place], demoProfile());
  assert.equal(result.eligible.length, 0);
  assert.equal(result.pending[0].menu, null);
  assert.match(result.pending[0].issues[0], /메뉴·가격/);
});

test('ranking and booking simulation do not mutate caller state', () => {
  const restaurants = clone(DEMO_RESTAURANTS);
  const before = JSON.stringify(restaurants);
  const profile = demoProfile();
  const profileBefore = JSON.stringify(profile);
  rankMenus(restaurants, profile);
  assert.equal(JSON.stringify(restaurants), before);
  assert.equal(JSON.stringify(profile), profileBefore);
});

test('Kakao walking directions include explicit start and destination and safely encode labels', () => {
  const url = kakaoDirections({ name: '동대입구역/출발', lat: 37.559034, lng: 127.005925 }, { name: '한 끼 & 국밥', lat: 37.56032, lng: 127.00514 });
  assert.ok(url.startsWith('https://map.kakao.com/link/by/walk/'));
  assert.ok(url.includes('%2F'));
  assert.ok(url.includes('%26'));
  assert.ok(url.includes('37.559034,127.005925'));
  assert.ok(url.includes('37.56032,127.00514'));
  assert.throws(() => kakaoDirections(null, {}), /목적지 좌표/);
});

test('Kakao direction links support destination-only route when current position is not yet available', () => {
  assert.equal(kakaoDirections(null, { placeId: '12345' }), 'https://map.kakao.com/link/to/12345');
  assert.ok(kakaoDirections(null, DEMO_RESTAURANTS[0]).startsWith('https://map.kakao.com/link/to/'));
});

test('Korean day is independent of host timezone and UTC midnight', () => {
  assert.equal(kstDate('2026-11-26T15:00:00.000Z'), '2026-11-27');
  assert.equal(kstDate('2026-11-26T14:59:59.000Z'), '2026-11-26');
});

test('weekday notification next occurrence is 11:40 Korea, including weekend rollover', () => {
  const schedule = { ...demoProfile().notification, enabled: true };
  assert.equal(nextLunch(schedule, '2026-11-26T01:00:00.000Z'), '2026-11-26T02:40:00.000Z');
  assert.equal(nextLunch(schedule, '2026-11-27T02:40:01.000Z'), '2026-11-30T02:40:00.000Z');
  assert.equal(nextLunch(schedule, '2026-11-26T02:40:00.000Z'), '2026-11-26T02:40:00.000Z');
});

test('disabled or invalid schedules do not register or return next alarms', () => {
  assert.equal(nextLunch(demoProfile().notification, '2026-11-26T01:00:00.000Z'), null);
  assert.equal(nextLunch({ enabled: true, days: [], time: '11:40', timezone: 'Asia/Seoul' }), null);
  assert.equal(nextLunch({ enabled: true, days: [1], time: '24:00', timezone: 'Asia/Seoul' }), null);
});

test('changing the schedule computes only the new occurrence', () => {
  const original = { enabled: true, days: [1, 2, 3, 4, 5], time: '11:40', timezone: 'Asia/Seoul' };
  const revised = { ...original, time: '12:10' };
  assert.equal(nextLunch(original, '2026-11-26T01:00:00Z'), '2026-11-26T02:40:00.000Z');
  assert.equal(nextLunch(revised, '2026-11-26T01:00:00Z'), '2026-11-26T03:10:00.000Z');
});

const request = { type: 'request', key: 'test-one', restaurantId: 'demo-sodam', slot: '2026-11-26T12:20:00+09:00', partySize: 1, scenario: 'confirmed' };

test('duplicate taps and network retries reuse one fake provider booking', () => {
  const initial = { requests: [] };
  const first = simulateReservation(initial, request);
  const again = simulateReservation(first.state, request);
  assert.equal(initial.requests.length, 0);
  assert.equal(again.state.requests.length, 1);
  assert.equal(first.result.confirmationId, again.result.confirmationId);
  assert.equal(again.result.demo, true);
});

test('one idempotency key cannot book another restaurant or time', () => {
  const first = simulateReservation(undefined, request);
  const conflict = simulateReservation(first.state, { ...request, slot: '2026-11-26T12:40:00+09:00' });
  assert.equal(conflict.result.status, 'conflict');
  assert.equal(conflict.state.requests.length, 1);
});

test('unavailable seat produces explicit alternative slots without booking one automatically', () => {
  const result = simulateReservation(undefined, { ...request, scenario: 'sold_out' });
  assert.equal(result.result.status, 'unavailable');
  assert.equal(result.result.confirmationId, null);
  assert.deepEqual(result.result.alternatives, ['2026-11-26T03:40:00.000Z', '2026-11-26T04:00:00.000Z']);
  assert.equal(result.state.requests.length, 1);
});

test('unknown response remains checking until existing request is reconciled', () => {
  const first = simulateReservation(undefined, { ...request, scenario: 'unknown' });
  assert.equal(first.result.status, 'checking');
  assert.equal(first.result.confirmationId, null);
  const retry = simulateReservation(first.state, { ...request, scenario: 'confirmed' });
  assert.equal(retry.result.status, 'checking');
  assert.equal(retry.state.requests.length, 1);
  const reconciled = simulateReservation(retry.state, { type: 'reconcile', key: request.key });
  assert.equal(reconciled.result.status, 'confirmed');
  assert.equal(reconciled.result.confirmationId, 'DEMO-test-one');
  assert.equal(reconciled.state.requests.length, 1);
  assert.equal(reconciled.state.requests[0].status, 'confirmed');
});

test('fake reservations require explicit one-person payload with date and idempotency key', () => {
  assert.equal(simulateReservation(undefined, { ...request, partySize: 2 }).result.status, 'invalid');
  assert.equal(simulateReservation(undefined, { ...request, key: '' }).result.status, 'invalid');
  assert.equal(simulateReservation(undefined, { ...request, slot: '나중에' }).result.status, 'invalid');
  assert.equal(simulateReservation(undefined, { type: 'reconcile', key: 'missing' }).result.status, 'not_found');
});
