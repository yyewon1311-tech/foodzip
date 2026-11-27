import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchWalk, fetchTransit, searchOrigins, searchRestaurants } from '../lib/server/kakao.mjs';

const KEY = 'TEST_ONLY_KAKAO_CREDENTIAL';
const ORIGIN = { lat: 37.559034, lng: 127.005925 };
const DESTINATION = { lat: 37.56032, lng: 127.00514 };
const PLACE = { id: '12345', place_name: '공식 검색 결과 식당', address_name: '서울 중구 테스트길',
  road_address_name: '서울 중구 도로명길', x: String(DESTINATION.lng), y: String(DESTINATION.lat),
  category_name: '음식점 > 한식', distance: '210', phone: '02-000-0000' };

test('all Kakao calls fail before fetching when no server key is configured', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw Error('must not fetch'); };
  for (const call of [
    () => searchOrigins('동대입구역', '', fetcher),
    () => searchRestaurants(ORIGIN, undefined, fetcher),
    () => fetchWalk(ORIGIN, DESTINATION, '  ', fetcher),
    () => fetchTransit(ORIGIN, DESTINATION, '', fetcher),
  ]) await assert.rejects(call, { code: 'NOT_CONFIGURED' });
  assert.equal(calls, 0);
});

test('origin search uses exact Kakao keyword fields with secret only in Authorization header', async () => {
  const result = await searchOrigins('동대입구역', KEY, async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://dapi.kakao.com');
    assert.equal(parsed.pathname, '/v2/local/search/keyword.json');
    assert.equal(parsed.searchParams.get('query'), '동대입구역');
    assert.ok(!url.includes(KEY));
    assert.equal(options.headers.Authorization, `KakaoAK ${KEY}`);
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ documents: [PLACE] });
  });
  assert.deepEqual(result, [{ id: '12345', name: PLACE.place_name, address: PLACE.road_address_name, ...DESTINATION }]);
  assert.ok(!JSON.stringify(result).includes(KEY));
});

test('a typed address falls back to Kakao address lookup when keyword search is empty', async () => {
  const paths = [];
  const result = await searchOrigins('서울 중구 도로명길', KEY, async (url) => {
    const path = new URL(url).pathname;
    paths.push(path);
    return Response.json({ documents: path.includes('keyword') ? [] : [{ address_name: '서울 중구 도로명길', x: '127.00514', y: '37.56032' }] });
  });
  assert.deepEqual(paths, ['/v2/local/search/keyword.json', '/v2/local/search/address.json']);
  assert.equal(result[0].name, '서울 중구 도로명길');
  assert.equal(result[0].lat, DESTINATION.lat);
});

test('nearby restaurant search uses FD6 and never invents menus, prices or walking times', async () => {
  const restaurants = await searchRestaurants(ORIGIN, KEY, async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/v2/local/search/category.json');
    assert.equal(parsed.searchParams.get('category_group_code'), 'FD6');
    assert.equal(parsed.searchParams.get('x'), String(ORIGIN.lng));
    assert.equal(parsed.searchParams.get('y'), String(ORIGIN.lat));
    assert.equal(parsed.searchParams.get('sort'), 'distance');
    assert.equal(parsed.searchParams.get('radius'), '2000');
    assert.equal(options.headers.Authorization, `KakaoAK ${KEY}`);
    // Even unexpected provider fields must not become verified menu evidence.
    return Response.json({ documents: [{ ...PLACE, rating: 5, walkMinutes: 2, menus: [{ name: '국밥', price: 10000 }] },
      { ...PLACE, id: 'invalid-coordinate', x: 'not-a-number' }] });
  });
  assert.equal(restaurants.length, 1);
  const place = restaurants[0];
  assert.equal(place.id, PLACE.id);
  assert.equal(place.demo, false);
  assert.equal(place.rating, null);
  assert.equal(place.distanceMeters, 210);
  assert.equal(place.walkMinutes, null);
  assert.equal(place.walkEvidence.verified, false);
  assert.equal(place.lunchOpen, null);
  assert.deepEqual(place.reservation, { kind: 'unknown' });
  assert.equal(place.menus[0].name, '메뉴 정보 미확인');
  assert.equal(place.menus[0].price, null);
  assert.equal(place.menus[0].evidence.verified, false);
  assert.equal(place.menus[0].ingredientsComplete, false);
  assert.deepEqual(place.menus[0].traitEvidence, {});
});

test('walking request uses longitude/latitude and seconds without rounding a 15-minute exclusion away', async () => {
  const result = await fetchWalk(ORIGIN, DESTINATION, KEY, async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/v2/routing/walk');
    for (const [name, expected] of Object.entries({ start_x: ORIGIN.lng, start_y: ORIGIN.lat, end_x: DESTINATION.lng, end_y: DESTINATION.lat }))
      assert.equal(parsed.searchParams.get(name), String(expected));
    assert.equal(parsed.searchParams.get('input_coord'), 'WGS84');
    assert.equal(parsed.searchParams.get('route_mode'), 'SHORTEST');
    assert.equal(options.headers.Authorization, `KakaoAK ${KEY}`);
    return Response.json({ status: 'OK', route: { properties: { totalTime: 901, totalDistance: 1100 } } });
  });
  assert.equal(result.minutes, 901 / 60);
  assert.equal(result.distanceMeters,1100);
  assert.ok(result.minutes > 15);
  assert.equal(result.verified, true);
  assert.match(result.source, /카카오맵/);
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
});

test('no walking route means unverified time, never a straight-distance estimate', async () => {
  const result = await fetchWalk(ORIGIN, DESTINATION, KEY, async () => Response.json({
    status: 'ROUTE_RESULT_NOT_FOUND', route: { properties: { totalTime: 60, totalDistance: 10 } },
  }));
  assert.equal(result.minutes, null);
  assert.equal(result.verified, false);
});

test('success without a valid numeric totalTime is rejected instead of estimated', async () => {
  for (const seconds of [undefined, null, '600', -1, 1.5]) {
    await assert.rejects(() => fetchWalk(ORIGIN, DESTINATION, KEY, async () => Response.json({
      status: 'OK', route: { properties: { totalTime: seconds, totalDistance: 300 } },
    })), { code: 'INVALID_UPSTREAM_RESPONSE' });
  }
});

test('upstream errors, bad JSON, and thrown exceptions never expose credentials', async () => {
  const fetchers = [
    async () => new Response(KEY, { status: 401 }),
    async () => new Response(KEY, { status: 429 }),
    async () => new Response(KEY, { status: 200 }),
    async () => { throw new Error(`credential=${KEY}`); },
  ];
  for (const fetcher of fetchers) await assert.rejects(() => fetchWalk(ORIGIN, DESTINATION, KEY, fetcher), (error) => {
    assert.ok(!String(error).includes(KEY));
    assert.ok(!JSON.stringify(error).includes(KEY));
    assert.match(error.code, /^UPSTREAM_/);
    return true;
  });
});

test('a timed-out request aborts and returns a sanitized timeout error', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let signal;
  const pending = fetchWalk(ORIGIN, DESTINATION, KEY, async (url, options) => {
    signal = options.signal;
    return await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error(KEY)), { once: true }));
  });
  t.mock.timers.tick(8001);
  await assert.rejects(pending, { code: 'UPSTREAM_TIMEOUT' });
  assert.equal(signal.aborted, true);
  t.mock.timers.reset();
});

test('invalid queries and coordinates do not produce provider requests', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw Error('must not fetch'); };
  await assert.rejects(() => searchOrigins('가', KEY, fetcher), { code: 'INVALID_QUERY' });
  await assert.rejects(() => searchRestaurants({ lat: 91, lng: 127 }, KEY, fetcher), { code: 'INVALID_COORDINATES' });
  await assert.rejects(() => fetchWalk(ORIGIN, { lat: 37, lng: NaN }, KEY, fetcher), { code: 'INVALID_COORDINATES' });
  assert.equal(calls, 0);
});

test('transit uses the official publictraffic endpoint and fastest actual route',async()=>{
 const result=await fetchTransit(ORIGIN,DESTINATION,KEY,async(url,options)=>{
  const parsed=new URL(url);assert.equal(parsed.pathname,'/v2/routing/publictraffic');assert.equal(parsed.searchParams.get('start_x'),String(ORIGIN.lng));
  assert.equal(parsed.searchParams.get('end_y'),String(DESTINATION.lat));assert.equal(parsed.searchParams.get('input_coord'),'WGS84');
  assert.equal(options.headers.Authorization,`KakaoAK ${KEY}`);assert.equal(options.redirect,'manual');
  return Response.json({status:'OK',routes:[
   {properties:{type:'BUS',totalTime:1200,totalDistance:3500,transfers:0}},
   {properties:{type:'SUBWAY',totalTime:901,totalDistance:4100,transfers:1}},
   {properties:{type:'WALKING',totalTime:200,totalDistance:100}},
  ]});
 });
 assert.equal(result.minutes,901/60);assert.equal(result.distanceMeters,4100);assert.equal(result.type,'SUBWAY');assert.equal(result.transfers,1);assert.equal(result.verified,true);
 assert.match(result.source,/대중교통/);
});

test('unavailable or malformed transit routes never become estimated times',async()=>{
 const replies=[{status:'NO_RESULTS'},{status:'OK',routes:[]},{status:'OK',routes:[{properties:{type:'BUS',totalTime:'300',totalDistance:200}}]},
  {status:'OK',routes:[{properties:{type:'BUS',totalTime:300,totalDistance:-1}}]}];
 for(const reply of replies){const result=await fetchTransit(ORIGIN,DESTINATION,KEY,async()=>Response.json(reply));assert.equal(result.verified,false);assert.equal(result.minutes,null);assert.equal(result.distanceMeters,null);}
});
