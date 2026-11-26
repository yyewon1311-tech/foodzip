/** All places, prices, reviews, walking times and booking integrations below are fictional test fixtures. */
export const DEMO_NOTICE = '데모 · 가상 식당과 모의 경로·가격·예약 데이터입니다. 실제 조회·예약이 아닙니다.';
const CHECKED_AT = '2026-11-26T02:40:00.000Z';
const evidence = (quote) => ({ verified: true, source: '데모 픽스처 · 가상 메뉴 설명', quote, checkedAt: CHECKED_AT });
const lean = (quote = '데모 메뉴 설명: 조리 후 뜬 지방을 걷어내고 살코기를 넣은 맑은 국물입니다.') => ({ '기름진 음식': { verdict: 'allow', quote, source: '데모 픽스처 · 가상 메뉴 설명' } });
const oily = { '기름진 음식': { verdict: 'exclude', quote: '데모 메뉴 설명: 기름에 튀긴 고기를 올리고 진한 기름장을 더합니다.', source: '데모 픽스처 · 가상 메뉴 설명' } };
const walk = (minutes) => ({ walkMinutes: minutes, walkEvidence: { verified: true, source: '데모 픽스처 · 가상 도보 경로 응답 (실제 API 조회 아님)', checkedAt: CHECKED_AT } });
const menu = (id, name, price, tags, ingredients, description, traitEvidence = lean()) => ({ id, name, price, tags, ingredients, ingredientsComplete: true, description, evidence: evidence(`데모 메뉴판: ${name} ${price == null ? '가격 미확인' : `${price.toLocaleString('ko-KR')}원`}. ${description}`), traitEvidence });
const place = (id, name, lat, lng, minutes, menus, reservation = { kind: 'unknown' }) => ({ id, name, lat, lng, address: '서울 중구 동대입구역 인근 · 가상 주소', demo: true, rating: null, lunchOpen: true, lunchEvidence: { source: '데모 픽스처 · 가상 점심 영업시간', quote: '월~금 11:00~14:30', checkedAt: CHECKED_AT }, ...walk(minutes), menus, reservation });

export const DEMO_RESTAURANTS = [
  place('demo-sodam', '소담국밥 (데모)', 37.56032, 127.00514, 6, [
    menu('sodam-fried', '바삭 고기 국밥', 12000, ['국밥', '튀김'], ['쌀', '돼지고기', '식용유'], '튀긴 고기와 기름장을 얹은 가상 메뉴.', oily),
    menu('sodam-clear', '맑은 살코기 국밥', 11000, ['국밥', '맑은 국물'], ['쌀', '돼지사태', '무', '대파', '소금'], '지방을 걷어낸 국물에 삶은 살코기를 담은 가상 메뉴.'),
  ], { kind: 'api', provider: 'demo', verified: true }),
  place('demo-malgum', '맑은 한 그릇 (데모)', 37.55798, 127.00832, 9, [
    menu('malgum-beef', '맑은 소고기 국밥', 13000, ['국밥', '소고기'], ['쌀', '소고기', '무', '대파', '소금'], '국물의 뜬 지방을 걷어내고 양지를 얇게 썰어 올린 가상 메뉴.'),
  ], { kind: 'link', provider: 'demo-link', url: 'https://example.com/#demo-reservation' }),
  place('demo-ongi', '온기식탁 (데모)', 37.55683, 127.00324, 12, [
    menu('ongi-sprout', '콩나물 국밥', 9500, ['국밥', '콩나물'], ['쌀', '콩나물', '무', '대파', '달걀', '소금'], '볶거나 튀기지 않고 맑은 채수로 끓인 가상 메뉴.', lean('데모 메뉴 설명: 식용유를 넣지 않고 채수로 끓인 국밥입니다.')),
  ]),
  place('demo-expensive', '여유국밥 (데모)', 37.5605, 127.0081, 8, [
    menu('expensive-special', '특선 국밥', 18000, ['국밥'], ['쌀', '소고기', '무'], '맑은 국물의 고가 가상 메뉴.'),
  ]),
  place('demo-far', '먼길국밥 (데모)', 37.5685, 127.0111, 21, [
    menu('far-clear', '맑은 국밥', 10000, ['국밥'], ['쌀', '소고기', '무'], '도보 제한을 넘는 가상 식당의 메뉴.'),
  ]),
  place('demo-evidence-unknown', '오늘국밥 (데모)', 37.5601, 127.0061, 5, [
    menu('unknown-trait', '국밥', 10000, ['국밥'], ['쌀', '돼지고기'], '기름 사용량과 지방 제거 과정에 관한 정보가 없는 가상 메뉴.', {}),
  ]),
  place('demo-price-unknown', '빈칸식당 (데모)', 37.5584, 127.0068, 7, [
    menu('unknown-price', '맑은 국밥', null, ['국밥'], ['쌀', '소고기', '무'], '메뉴 단품 가격이 없는 가상 메뉴.'),
  ]),
  { ...place('demo-walk-unknown', '골목한상 (데모)', 37.5582, 127.007, 3, [
    menu('unknown-walk', '맑은 국밥', 10000, ['국밥'], ['쌀', '소고기', '무'], '도보 경로 조회가 되지 않은 가상 식당의 메뉴.'),
  ]), walkMinutes: null, walkEvidence: { verified: false, source: '도보 경로 미조회' } },
  { ...place('demo-hours-unknown', '점심한술 (데모)', 37.5598, 127.0046, 8, [
    menu('unknown-hours', '국밥', 11000, ['국밥'], ['쌀', '소고기', '무'], '점심 영업 여부가 확인되지 않은 가상 식당의 메뉴.'),
  ]), lunchOpen: null },
  { ...place('demo-closed', '저녁국밥 (데모)', 37.5593, 127.0068, 4, [
    menu('closed-soup', '맑은 국밥', 10000, ['국밥'], ['쌀', '소고기', '무'], '저녁에만 영업하는 가상 식당의 메뉴.'),
  ]), lunchOpen: false },
];

export const demoRestaurants = DEMO_RESTAURANTS;
export const DEMO_ORIGIN = { name: '서울 동대입구역 · 데모 출발지', lat: 37.559034, lng: 127.005925 };
