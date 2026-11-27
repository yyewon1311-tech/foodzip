/** Server-only Kakao adapter. Never import this module into a browser bundle.
 * Official contracts: https://developers.kakao.com/docs/ko/kakaomap/rest-api
 */
const API_ORIGIN = 'https://dapi.kakao.com';
const TIMEOUT_MS = 8000;
const WALK_SOURCE = '카카오맵 도보 경로 조회 API';
const TRANSIT_SOURCE = '카카오맵 대중교통 경로 조회 API';

export class KakaoError extends Error {
  constructor(code) {
    // Keep upstream response bodies, URLs, and credentials out of error messages.
    super(code);
    this.name = 'KakaoError';
    this.code = code;
  }
}

function checkKey(key) {
  if (typeof key !== 'string' || !key.trim()) throw new KakaoError('NOT_CONFIGURED');
  if (/[\r\n]/.test(key)) throw new KakaoError('INVALID_CONFIGURATION');
  return key.trim();
}

function coordinates(value) {
  if (!value || typeof value.lat !== 'number' || typeof value.lng !== 'number'
    || !Number.isFinite(value.lat) || !Number.isFinite(value.lng)
    || value.lat < -90 || value.lat > 90 || value.lng < -180 || value.lng > 180) {
    throw new KakaoError('INVALID_COORDINATES');
  }
  return value;
}

function locationOf(document) {
  if (typeof document?.x !== 'string' || !document.x.trim()
    || typeof document?.y !== 'string' || !document.y.trim()) return null;
  const lat = Number(document.y), lng = Number(document.x);
  try { return coordinates({ lat, lng }); } catch { return null; }
}

const text = (value, limit = 300) => typeof value === 'string' ? value.slice(0, limit) : '';

async function request(path, parameters, key, fetcher) {
  const credential = checkKey(key);
  const url = new URL(path, API_ORIGIN);
  for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, String(value));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetcher(url.toString(), {
      method: 'GET',
      headers: { Authorization: `KakaoAK ${credential}`, Accept: 'application/json' },
      signal: controller.signal,
      redirect: 'manual',
    });
    if (!response.ok) throw new KakaoError(response.status === 429 ? 'UPSTREAM_RATE_LIMITED' : 'UPSTREAM_UNAVAILABLE');
    const data = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new KakaoError('INVALID_UPSTREAM_RESPONSE');
    return data;
  } catch (error) {
    if (error instanceof KakaoError) throw error;
    throw new KakaoError(controller.signal.aborted || error?.name === 'AbortError' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
  }
}

function documents(data) {
  if (!Array.isArray(data.documents)) throw new KakaoError('INVALID_UPSTREAM_RESPONSE');
  return data.documents.slice(0, 15);
}

/** Station, business name, or a street address. Only provider-returned coordinates are used. */
export async function searchOrigins(query, key, fetcher = fetch) {
  checkKey(key);
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 100) throw new KakaoError('INVALID_QUERY');
  const data = await request('/v2/local/search/keyword.json', { query: query.trim(), size: 10 }, key, fetcher);
  const found = documents(data).flatMap((document) => {
    const location = locationOf(document);
    if (!location || !document.id || !document.place_name) return [];
    return [{ id: text(document.id, 100), name: text(document.place_name), address: text(document.road_address_name || document.address_name), ...location }];
  });
  if (found.length) return found;
  const addresses = await request('/v2/local/search/address.json', { query: query.trim(), size: 10 }, key, fetcher);
  return documents(addresses).flatMap((document) => {
    const location = locationOf(document);
    if (!location || !document.address_name) return [];
    return [{ id: `address:${location.lng},${location.lat}`, name: text(document.address_name), address: text(document.address_name), ...location }];
  });
}

/** Place search does not provide menu prices, ingredients, ratings or opening hours. */
export async function searchRestaurants(origin, key, fetcher = fetch) {
  checkKey(key);
  coordinates(origin);
  const data = await request('/v2/local/search/category.json', {
    category_group_code: 'FD6', x: origin.lng, y: origin.lat,
    radius: 2000, sort: 'distance', size: 15,
  }, key, fetcher);
  return documents(data).flatMap((document) => {
    const location = locationOf(document);
    if (!location || !document.id || !document.place_name) return [];
    const id = text(document.id, 100);
    const distance = typeof document.distance === 'string' && document.distance.trim() ? Number(document.distance) : NaN;
    return [{
      id, name: text(document.place_name), address: text(document.road_address_name || document.address_name), ...location,
      category: text(document.category_name), phone: text(document.phone, 50),
      placeUrl: `https://map.kakao.com/link/map/${encodeURIComponent(id)}`,
      distanceMeters: Number.isFinite(distance) && distance >= 0 ? distance : null,
      rating: null, lunchOpen: null, lunchEvidence: { verified: false, source: '점심 영업 정보 미확인' },
      walkMinutes: null, walkEvidence: { verified: false, source: '도보 경로 미조회' },
      menus: [{ id: `kakao:${id}:unknown`, name: '메뉴 정보 미확인', price: null,
        tags: [], ingredients: [], ingredientsComplete: false, description: '',
        evidence: { verified: false }, traitEvidence: {} }],
      reservation: { kind: 'unknown' }, demo: false,
    }];
  });
}

/** totalTime is seconds. Never estimate walking time from straight-line distance. */
export async function fetchWalk(origin, destination, key, fetcher = fetch) {
  checkKey(key);
  coordinates(origin);
  coordinates(destination);
  const data = await request('/v2/routing/walk', {
    start_x: origin.lng, start_y: origin.lat, end_x: destination.lng, end_y: destination.lat,
    input_coord: 'WGS84', route_mode: 'SHORTEST',
  }, key, fetcher);
  const checkedAt = new Date().toISOString();
  if (data.status !== 'OK') return { minutes: null, verified: false, source: WALK_SOURCE, checkedAt };
  const seconds = data.route?.properties?.totalTime;
  if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds < 0) throw new KakaoError('INVALID_UPSTREAM_RESPONSE');
  const meters=data.route?.properties?.totalDistance;
  return { minutes: seconds / 60, distanceMeters:Number.isFinite(meters)&&meters>=0?meters:null, verified: true, source: WALK_SOURCE, checkedAt };
}

/** Actual public-transport duration includes provider-returned route walking sections. */
export async function fetchTransit(origin,destination,key,fetcher=fetch){
  checkKey(key);coordinates(origin);coordinates(destination);
  const data=await request('/v2/routing/publictraffic',{
    start_x:origin.lng,start_y:origin.lat,end_x:destination.lng,end_y:destination.lat,input_coord:'WGS84',
  },key,fetcher);
  const checkedAt=new Date().toISOString();
  const unverified={minutes:null,distanceMeters:null,verified:false,source:TRANSIT_SOURCE,checkedAt};
  if(data.status!=='OK')return unverified;
  const routes=(Array.isArray(data.routes)?data.routes:[]).filter(r=>{
    const p=r?.properties;return ['BUS','SUBWAY','BUS_AND_SUBWAY'].includes(p?.type)
      &&Number.isInteger(p.totalTime)&&p.totalTime>=0&&Number.isInteger(p.totalDistance)&&p.totalDistance>=0;
  }).sort((a,b)=>a.properties.totalTime-b.properties.totalTime||a.properties.totalDistance-b.properties.totalDistance);
  if(!routes.length)return unverified;
  const p=routes[0].properties;
  return {minutes:p.totalTime/60,distanceMeters:p.totalDistance,verified:true,source:TRANSIT_SOURCE,checkedAt,
    type:p.type,transfers:Number.isInteger(p.transfers)&&p.transfers>=0?p.transfers:null};
}
