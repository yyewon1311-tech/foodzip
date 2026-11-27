/** Pure recommendation, schedule and demo booking logic. No network or storage side effects. */
import { restaurantPreference } from './cuisine.mjs';
const KST_OFFSET = 9 * 60 * 60 * 1000;
const normalized = (value) => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ko-KR').replace(/\s+/g, '').trim();
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const validCoord = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export function emptyProfile() {
  return {
    version: 1,
    isDemo: false,
    likes: [],
    excludes: [],
    maxWalkMinutes: null,
    maxTransitMinutes: 45,
    travelMode: 'walk',
    budget: null,
    originMode: 'current',
    origin: null,
    notification: { enabled: false, days: [], time: '', timezone: 'Asia/Seoul' },
  };
}

export function demoProfile() {
  return {
    ...emptyProfile(),
    isDemo: true,
    likes: ['국밥'],
    excludes: ['기름진 음식'],
    maxWalkMinutes: 15,
    budget: 15000,
    originMode: 'fixed',
    origin: { name: '서울 동대입구역 · 데모 출발지', lat: 37.559034, lng: 127.005925 },
    notification: { enabled: false, days: [1, 2, 3, 4, 5], time: '11:40', timezone: 'Asia/Seoul' },
  };
}

/** Profile validation permits an unresolved named origin so preferences can be saved without an API key. */
export function validateProfile(profile) {
  const errors = [];
  if (!profile || typeof profile !== 'object') return { valid: false, errors: ['설정 정보가 올바르지 않아요.'] };
  for (const [key, label] of [['likes', '선호 음식'], ['excludes', '항상 제외할 음식']]) {
    if (!Array.isArray(profile[key]) || profile[key].length > 30 || profile[key].some((value) => !hasText(value) || value.length > 80)) {
      errors.push(`${label}은 80자 이내 항목을 최대 30개까지 입력해 주세요.`);
    }
  }
  const useTransit=profile.recommendationMode==='walking'&&profile.travelMode==='traffic';
  if (!useTransit&&(!Number.isFinite(profile.maxWalkMinutes) || profile.maxWalkMinutes < 1 || profile.maxWalkMinutes > 120)) errors.push('최대 도보 시간은 1~120분으로 입력해 주세요.');
  if(profile.travelMode!==undefined&&!['walk','traffic'].includes(profile.travelMode))errors.push('이동수단은 도보 또는 대중교통을 선택해 주세요.');
  const transitLimit=profile.maxTransitMinutes===undefined?45:profile.maxTransitMinutes;
  if(useTransit&&(!Number.isFinite(transitLimit)||transitLimit<1||transitLimit>240))errors.push('최대 대중교통 시간은 1~240분으로 입력해 주세요.');
  if (profile.recommendationMode !== 'walking' && (!Number.isInteger(profile.budget) || profile.budget < 1000 || profile.budget > 1000000)) errors.push('한 끼 예산은 1,000~1,000,000원으로 입력해 주세요.');
  if (!['current', 'fixed'].includes(profile.originMode)) errors.push('출발지 방식을 선택해 주세요.');
  if (profile.originMode === 'fixed') {
    const origin = profile.origin;
    if (!origin || !hasText(origin.name)) errors.push('지정 출발지의 역명이나 주소를 입력해 주세요.');
    if (origin && (origin.lat != null || origin.lng != null) && !(validCoord(origin.lat, -90, 90) && validCoord(origin.lng, -180, 180))) errors.push('출발지 좌표가 올바르지 않아요. 장소를 다시 선택해 주세요.');
  }
  const notification = profile.notification;
  if (!notification || typeof notification.enabled !== 'boolean') errors.push('알림 설정이 올바르지 않아요.');
  else {
    if ((notification.enabled || notification.time !== '') && !validScheduleTime(notification.time)) errors.push('알림 시각은 00:00~23:59 형식으로 입력해 주세요.');
    if (!Array.isArray(notification.days) || notification.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) errors.push('알림 요일이 올바르지 않아요.');
    else if (notification.enabled && notification.days.length === 0) errors.push('알림 받을 요일을 하나 이상 선택해 주세요.');
    if (notification.timezone !== 'Asia/Seoul') errors.push('알림 시간대는 한국 시간(Asia/Seoul)을 사용해 주세요.');
  }
  return { valid: errors.length === 0, errors };
}

function verifiedEvidence(evidence) {
  return evidence?.verified === true && hasText(evidence.source) && hasText(evidence.quote);
}

function subjectiveExclusion(value) {
  return /(기름|느끼|자극|매운|맵|짜게|짜지|건강|담백|가벼운)/.test(normalized(value));
}

function traitFor(menu, term) {
  const traits = menu.traitEvidence ?? {};
  return Object.entries(traits).find(([key]) => normalized(key) === normalized(term))?.[1];
}

function termsFor(term) {
  const aliases = {
    돼지고기: ['돼지고기', '돼지', '돈육'],
    소고기: ['소고기', '쇠고기', '우육'],
    닭고기: ['닭고기', '닭', '계육'],
    해산물: ['해산물', '새우', '오징어', '조개', '홍합', '바지락', '게살', '굴'],
  };
  return (aliases[normalized(term)] ?? [term]).map(normalized);
}

function matchesTerm(menu, term) {
  const values = [menu.name, ...(menu.tags ?? []), ...(menu.ingredients ?? [])].map(normalized);
  return termsFor(term).some((token) => token && values.some((value) => value.includes(token)));
}

function evaluateMenu(restaurant, menu, profile) {
  const issues = [];
  const violations = [];
  if(restaurant.googlePlaceId){
    if(!Number.isFinite(restaurant.rating)||!Number.isFinite(restaurant.userRatingCount)) issues.push('평점·평가 수 미확인');
    else if(restaurant.rating<4||restaurant.userRatingCount<100) violations.push('평점 4.0 · 평가 100개 조건 미달');
  }
  const reasons = [];
  if (restaurant.demo && !profile.isDemo) issues.push('데모 식당은 실제 추천으로 사용할 수 없어요.');
  if (restaurant.lunchOpen === false) violations.push('점심시간에 영업하지 않아요.');
  else if (restaurant.lunchOpen !== true) issues.push('점심시간 영업 여부 미확인');
  if (!Number.isFinite(restaurant.walkMinutes) || restaurant.walkMinutes < 0 || restaurant.walkEvidence?.verified !== true || !hasText(restaurant.walkEvidence?.source)) issues.push('실제 도보 경로 시간 미확인');
  else if (restaurant.walkMinutes > profile.maxWalkMinutes) violations.push(`도보 ${restaurant.walkMinutes}분으로 최대 ${profile.maxWalkMinutes}분을 초과해요.`);
  if (!Number.isInteger(menu.price) || menu.price <= 0) issues.push('메뉴 1개 가격 미확인');
  else if (menu.price > profile.budget) violations.push(`메뉴 가격 ${menu.price.toLocaleString('ko-KR')}원으로 예산을 초과해요.`);
  if (!verifiedEvidence(menu.evidence)) issues.push('메뉴·가격 근거 미확인');

  for (const excluded of profile.excludes) {
    const trait = traitFor(menu, excluded);
    if (trait && hasText(trait.quote) && hasText(trait.source)) {
      if (trait.verdict === 'exclude') violations.push(`항상 제외한 '${excluded}'에 해당해요.`);
      else if (trait.verdict === 'allow') reasons.push(`${excluded} 제외 조건의 근거 확인`);
      else issues.push(`'${excluded}' 제외 조건의 근거 부족`);
    } else if (subjectiveExclusion(excluded)) {
      issues.push(`'${excluded}' 제외 조건의 근거 부족`);
    } else if (matchesTerm(menu, excluded)) {
      violations.push(`항상 제외한 '${excluded}'이 포함된 메뉴예요.`);
    } else if (menu.ingredientsComplete !== true || !verifiedEvidence(menu.evidence)) {
      issues.push(`'${excluded}' 포함 여부 미확인`);
    }
  }
  const preferred = profile.likes.filter((term) => matchesTerm(menu, term));
  if (preferred.length) reasons.unshift(`선호 음식 ${preferred.join('·')}에 잘 맞아요`);
  else reasons.unshift(profile.likes.length ? '선호 음식과 직접 일치하지 않지만 필수 조건을 확인했어요' : '설정한 필수 조건을 확인했어요');
  if (Number.isFinite(restaurant.walkMinutes)) reasons.push(`도보 ${restaurant.walkMinutes}분`);
  if (Number.isInteger(menu.price) && menu.price > 0) reasons.push(`한 메뉴 ${menu.price.toLocaleString('ko-KR')}원`);
  const score = preferred.length * 1000 - (Number.isFinite(restaurant.walkMinutes) ? restaurant.walkMinutes * 10 : 10000) + (Number.isFinite(restaurant.rating) ? restaurant.rating : 0);
  return { restaurant, menu, reasons, issues: [...new Set([...violations, ...issues])], score, status: violations.length ? 'excluded' : issues.length ? 'pending' : 'eligible' };
}

/** Select one best edible menu per restaurant, never weaken hard constraints, return no more than three eligible restaurants. */
export function rankMenus(restaurants, profile) {
  const validation = validateProfile(profile);
  if (!validation.valid) return { eligible: [], pending: [], excluded: [], errors: validation.errors, allEligibleCount: 0 };
  const groups = { eligible: [], pending: [], excluded: [] };
  if(profile.recommendationMode==='walking')return rankByWalking(restaurants,profile);
  const seen = new Set();
  for (const restaurant of Array.isArray(restaurants) ? restaurants : []) {
    if (!restaurant || !hasText(restaurant.id) || seen.has(restaurant.id)) continue;
    seen.add(restaurant.id);
    const menus = Array.isArray(restaurant.menus) ? restaurant.menus : [];
    if (menus.length === 0) {
      groups.pending.push({ restaurant, menu: null, reasons: [], issues: ['메뉴·가격 정보 미확인'], score: -Infinity, status: 'pending' });
      continue;
    }
    const evaluated = menus.map((menu) => evaluateMenu(restaurant, menu, profile));
    const compare = (left, right) => right.score - left.score || String(left.menu?.id).localeCompare(String(right.menu?.id));
    const best = evaluated.filter((candidate) => candidate.status === 'eligible').sort(compare)[0]
      ?? evaluated.filter((candidate) => candidate.status === 'pending').sort(compare)[0]
      ?? evaluated.sort(compare)[0];
    groups[best.status].push(best);
  }
  for (const values of Object.values(groups)) values.sort((left, right) => right.score - left.score || String(left.restaurant.id).localeCompare(String(right.restaurant.id)));
  return { ...groups, eligible: groups.eligible.slice(0, 10), allEligibleCount: groups.eligible.length, errors: [] };
}

/** Rank by selected real route, with metadata/name-based cuisine preferences. Prices are not a constraint. */
function rankByWalking(restaurants,profile){
  const groups={eligible:[],pending:[],excluded:[]};const seen=new Set();
  const transit=profile.travelMode==='traffic';
  const minutesKey=transit?'transitMinutes':'walkMinutes',distanceKey=transit?'transitDistanceMeters':'walkDistanceMeters',evidenceKey=transit?'transitEvidence':'walkEvidence';
  const limit=transit?(profile.maxTransitMinutes===undefined?45:profile.maxTransitMinutes):profile.maxWalkMinutes;
  const modeLabel=transit?'대중교통':'도보';
  for(const restaurant of Array.isArray(restaurants)?restaurants:[]){
    if(!restaurant?.id||seen.has(restaurant.id))continue;seen.add(restaurant.id);
    const verified=restaurant[evidenceKey]?.verified===true&&Number.isFinite(restaurant[minutesKey])&&restaurant[minutesKey]>=0;
    const status=!verified?'pending':restaurant[minutesKey]>limit?'excluded':'eligible';
    const issues=!verified?[`실제 ${modeLabel} 경로 미확인`]:status==='excluded'?[`최대 ${modeLabel} ${limit}분 초과`]:[];
    if(restaurant.demo&&!profile.isDemo){groups.pending.push({restaurant,menu:null,status:'pending',issues:['데모 식당은 실제 추천으로 사용할 수 없어요.'],reasons:[]});continue;}
    const preference=restaurantPreference(restaurant,profile);
    const reasons=preference.preference==='disliked'?[`안 땡기는 맛집 · ${preference.preferenceMatches.join('·')} 일치로 뒤에 보여요.`]
      :preference.preference==='liked'?[`내가 땡기는 맛집 · ${preference.preferenceMatches.join('·')}에 맞아요.`]
      :[`실제 ${modeLabel} 경로가 가까운 순서예요.`];
    if(preference.preferenceEvidence.some(item=>item.source==='name'))reasons.push('식당명 기준으로 취향을 반영했어요. 실제 메뉴·재료 포함 여부는 별도 확인해 주세요.');
    groups[status].push({restaurant:{...restaurant,cuisineTags:preference.cuisineTags},menu:restaurant.menus?.[0]||null,status,issues,reasons,...preference});
  }
  const preferenceOrder={liked:0,neutral:1,disliked:2};
  const validDistance=value=>Number.isFinite(value)&&value>=0?value:Infinity;
  const compare=(a,b)=>(preferenceOrder[a.preference]??1)-(preferenceOrder[b.preference]??1)||
    validDistance(a.restaurant[distanceKey])-validDistance(b.restaurant[distanceKey])||
    (a.restaurant[minutesKey]??Infinity)-(b.restaurant[minutesKey]??Infinity)||String(a.restaurant.id).localeCompare(String(b.restaurant.id));
  for(const rows of Object.values(groups))rows.sort(compare);
  return {...groups,eligible:groups.eligible.slice(0,30),allEligibleCount:groups.eligible.length,errors:[]};
}

export function kakaoDirections(origin, destination, mode = 'walk') {
  if (!destination) throw new TypeError('목적지가 필요해요.');
  const coordinates = (place) => validCoord(place?.lat, -90, 90) && validCoord(place?.lng, -180, 180);
  const label = (place) => `${encodeURIComponent(String(place.name || '선택한 장소'))},${place.lat},${place.lng}`;
  if (coordinates(destination) && coordinates(origin)) return `https://map.kakao.com/link/by/${['walk','traffic'].includes(mode)?mode:'walk'}/${label(origin)}/${label(destination)}`;
  if (coordinates(destination)) return `https://map.kakao.com/link/to/${label(destination)}`;
  if (hasText(destination.placeId)) return `https://map.kakao.com/link/to/${encodeURIComponent(destination.placeId)}`;
  throw new TypeError('목적지 좌표나 장소 ID가 필요해요.');
}

export function kstDate(date = new Date()) {
  const value = new Date(date);
  if (!Number.isFinite(value.getTime())) throw new TypeError('유효한 날짜가 필요해요.');
  return new Date(value.getTime() + KST_OFFSET).toISOString().slice(0, 10);
}

function validScheduleTime(time) {
  return typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

/** ISO timestamp of the next KST alarm. It does not register an alarm or request push permission. */
export function nextLunch(schedule, now = new Date()) {
  if (!schedule?.enabled || !validScheduleTime(schedule.time) || schedule.timezone !== 'Asia/Seoul' || !Array.isArray(schedule.days) || schedule.days.length === 0 || schedule.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return null;
  const instant = new Date(now);
  if (!Number.isFinite(instant.getTime())) return null;
  const local = new Date(instant.getTime() + KST_OFFSET);
  const [hours, minutes] = schedule.time.split(':').map(Number);
  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const localDay = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dayOffset));
    if (!schedule.days.includes(localDay.getUTCDay())) continue;
    const due = new Date(localDay.getTime() + hours * 3600000 + minutes * 60000 - KST_OFFSET);
    if (due.getTime() >= instant.getTime()) return due.toISOString();
  }
  return null;
}

/** Pure fake provider for the explicitly selected demo. All results are labelled demo and never call a booking service. */
export function simulateReservation(state = { requests: [] }, action = {}, now = new Date()) {
  const requests = structuredClone(Array.isArray(state.requests) ? state.requests : []);
  const finish = (result) => ({ state: { requests }, result: { demo: true, ...result } });
  const found = requests.find((request) => request.key === action.key);
  if (action.type === 'reconcile') {
    if (!found) return finish({ status: 'not_found', key: action.key, message: '기존 데모 요청을 찾을 수 없어요.' });
    if (found.status === 'checking') {
      found.status = 'confirmed';
      found.confirmationId = `DEMO-${found.key}`;
      found.result = { ...found.result, status: 'confirmed', confirmationId: found.confirmationId, message: '기존 요청을 재조회해 데모 확정 응답을 확인했어요.' };
    }
    return finish(found.result);
  }
  if (action.type !== 'request' || !hasText(action.key) || action.key.length > 200 || !hasText(action.restaurantId) || !hasText(action.slot) || !Number.isFinite(new Date(action.slot).getTime()) || action.partySize !== 1 || !['confirmed', 'sold_out', 'unknown'].includes(action.scenario ?? 'confirmed')) {
    return finish({ status: 'invalid', message: '식당·예약 시각·1명 인원·요청 식별자를 확인해 주세요.' });
  }
  if (found) {
    if (found.restaurantId !== action.restaurantId || new Date(found.slot).getTime() !== new Date(action.slot).getTime() || found.partySize !== action.partySize) return finish({ status: 'conflict', key: action.key, message: '같은 요청 식별자로 다른 예약을 접수할 수 없어요.' });
    return finish(found.result);
  }
  const scenario = action.scenario ?? 'confirmed';
  const result = {
    demo: true,
    key: action.key,
    restaurantId: action.restaurantId,
    slot: action.slot,
    partySize: 1,
    status: scenario === 'sold_out' ? 'unavailable' : scenario === 'unknown' ? 'checking' : 'confirmed',
    confirmationId: scenario === 'confirmed' ? `DEMO-${action.key}` : null,
    message: scenario === 'sold_out' ? '선택한 시간은 데모 재확인에서 마감됐어요. 다른 시간을 직접 선택해 주세요.' : scenario === 'unknown' ? '데모 응답이 끊겼어요. 새 예약을 보내지 말고 기존 요청을 조회해 주세요.' : '데모 예약 확정 응답을 받았어요. 실제 예약은 접수되지 않았어요.',
    ...(scenario === 'sold_out' ? { alternatives: [20, 40].map((minutes) => new Date(new Date(action.slot).getTime() + minutes * 60000).toISOString()) } : {}),
  };
  requests.push({ key: action.key, restaurantId: action.restaurantId, slot: action.slot, partySize: 1, scenario, status: result.status, confirmationId: result.confirmationId, createdAt: new Date(now).toISOString(), result });
  return finish(result);
}
