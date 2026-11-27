# 현재 구성: Google 식당 정보 + 카카오 국내 경로

사용자 조건은 localStorage에만 저장합니다. 실제 예약 연동은 없고 모든 예약은 명시된 데모입니다.

공개 방문자는 로그인 없이 출발지 검색과 도보 식당 추천을 사용할 수 있습니다. 개인 조건은 각자의 브라우저에 저장됩니다. 계정과 연결된 알림 API는 별도로 인증을 요구합니다.

Google Cloud의 Places API (New)와 결제 계정을 설정합니다. `GOOGLE_PLACES_API_KEY`는 서버 전용 검색 키입니다. 사진 표시에는 별도의 `GOOGLE_MAPS_BROWSER_KEY`를 사용합니다. 로컬 `.dev.vars`와 Sites 런타임 환경변수에 각각 등록합니다.

사진용 웹 키의 프로젝트에는 **Maps JavaScript API + Places UI Kit**을 활성화합니다. 이 키는 브라우저 요청에 보이므로 웹사이트 제한에 `https://honbap-lunch-yewon.yyewon1311.chatgpt.site/*`, `http://127.0.0.1:5173/*`를 등록하고 필요한 두 API만 허용합니다. 서버 검색 키와 같은 값을 넣으면 공개 응답에서 키를 제외하고 사진 기능을 비활성화합니다. 웹 키 변경 후에는 새로고침해야 합니다.

실사용은 음식 취향과 실제 이동 경로를 반영합니다. Google Text Search의 페이지를 이어 최대 30곳을 조회하고, 도보 또는 대중교통 경로를 카카오에서 확인합니다. 좋아하는 음식은 먼저, 싫어하는 음식은 맨 아래, 각 그룹 안에서는 실제 거리순으로 표시합니다. 가격·평점으로 후보를 제외하지 않습니다.

도보·대중교통 거리(m/km)와 시간은 카카오 경로의 `totalDistance`와 `totalTime`을 사용합니다. 대중교통 시간은 도보 구간을 포함한 경로 시간이며, API가 경로를 반환하지 않으면 미확인으로 둡니다. 대중교통 조회는 `/v2/routing/publictraffic`를 사용합니다. 구글 장소 좌표를 카카오 경로 조회에 전달하며 이름 일치 여부와 무관하게 실제 도보 경로를 확인합니다.

카드는 Google Places UI Kit의 세로형 사진 위젯과 원본 출처를 표시합니다. 화면 가까이 온 카드만 사진을 요청하며 Maps JavaScript SDK는 한 번 로드합니다. 사진 오류 시 음식 아이콘과 재시도 버튼을 표시하고 도보 추천은 계속 이용할 수 있습니다. 가격 영역은 표시하지 않습니다. 사진을 저장하거나 다른 가게 이미지로 대체하지 않습니다.

# 한끼의 여유

개인용 한국어 모바일 점심 추천 앱입니다. 실사용은 음식 취향과 선택한 이동수단의 실제 거리로 식당을 추천하고, 예시 체험에서는 기존 메뉴 조건 필터를 검증합니다. 카카오 장소 검색·도보 경로 조회·카카오맵 길찾기를 사용합니다.

## 실행

Node.js 22.13 이상과 npm을 설치한 뒤 프로젝트 폴더에서 실행하세요.

```sh
npm ci
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_amused_shiva.sql
npm run dev
```

개발 서버가 출력한 localhost 주소를 엽니다. 로그인은 `/signin-with-chatgpt?return_to=/`에서 로컬 개발용 계정으로 시뮬레이션됩니다. 휴대폰의 실제 위치/웹 푸시는 HTTPS 배포 주소에서 확인하세요. 호스팅된 사이트는 플랫폼 인증을 사용합니다.

```sh
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit
```

## 지금 사용할 수 있는 기능

- 실제 취향·제외 음식·도보 시간·예산·요일·시각 저장. 사용자 조건은 브라우저 localStorage에만 보관합니다.
- 현재 위치 또는 역명/주소 검색으로 출발지 선택. 위치는 추천을 요청할 때만 받으며 푸시 발송 시 위치를 읽지 않습니다.
- `예시로 체험하기`에서만 동대입구역/국밥/기름진 음식 제외/15분/15,000원/평일11:40 예시를 사용합니다. 예시는 실제 설정을 덮어쓰지 않고 실제 푸시와 예약을 전송하지 않습니다.
- 실제 모드: 선택한 이동수단의 최대 시간 안에서 최대 30곳을 추천합니다. 선호 음식은 ‘내가 땡기는 맛집’, 비선호 음식은 ‘안 땡기는 맛집’으로 표시합니다. 태그는 실제 Google 음식 종류와 일치가 확인된 카카오 분류를 사용하고, 부족하면 이름을 비교합니다. 식재료 포함 여부를 보장하지 않습니다.
- 별점은 식당명 옆에 작게 표시하고, 식당 상세에는 Places UI Kit의 별점·리뷰와 Google Maps의 추가 리뷰 링크를 제공합니다. 앱에 표시되는 리뷰는 구글의 제공 범위를 따릅니다.
- 실제 설정 저장 후 오늘 추천 탭으로 이동하고 ‘내 조건 설정 완료!’를 표시합니다.
- 예시 모드: 메뉴별 필수조건을 검사합니다. 가격·실제 경로·영업·주관적 제외조건 근거가 부족하면 보류합니다.
- 카카오맵 도보·대중교통 길찾기 링크. 데모 식당은 가상 위치로 연결됨을 화면에 표시합니다.
- 데모 예약에서 명시적 1명 예약, 좌석 마감과 대체 시각, 응답 끊김과 기존 요청 재확인, 중복 클릭 방지를 검증합니다.

## 카카오 REST API 키 연결 — 다음 단계

이미 카카오맵 사용 설정을 켰다면, 키를 HTML이나 채팅에 붙이지 말고 **서버 비밀 환경변수**로 등록합니다.

1. 로컬 실행: `.dev.vars.example`을 `.dev.vars`로 복사하고 `KAKAO_REST_API_KEY` 값을 직접 입력합니다. 이 파일은 Git에서 제외됩니다.
2. Sites 배포: 같은 이름 `KAKAO_REST_API_KEY`를 비밀 런타임 환경변수로 등록하고 배포에 반영합니다. 로컬 파일만 수정해도 배포 사이트가 자동으로 바뀌지는 않습니다.
3. 앱 `내 조건`에서 연결 상태를 확인한 뒤 출발지 검색과 주변 조회를 실행합니다. 키가 등록되어 있다는 사실과 API 조회 성공은 구분됩니다.
4. 지도를 앱 내부에 삽입하지 않고 카카오맵 길찾기를 외부로 여는 구성입니다. 현재 구성에는 지도 JavaScript 키가 필요하지 않습니다.

카카오 기본 장소 응답에는 전체 메뉴 가격·재료·점심 영업의 보장된 근거가 없습니다. 현재 도보 모드에서는 메뉴 정보가 없어도 실제 경로가 확인되면 추천합니다. 메뉴 필터를 다시 사용하려면 메뉴 근거가 필요합니다. `lib/server/menu-catalog.mjs`에 매장 제공/허가된 자료와 확인 시각, 메뉴 가격, 실제 음식 설명, 영업 확인을 연결해야 합니다. API 조회 실패는 도보 추정값으로 대체하지 않습니다. 데모 근거는 실제 매장 근거가 아닙니다.

공식 문서:
- https://developers.kakao.com/docs/ko/kakaomap/common
- https://developers.kakao.com/docs/ko/kakaomap/rest-api
- https://apis.map.kakao.com/web/guide/#routeurl

## 휴대폰 정기 푸시 연결

실제 계정에는 처음부터 알림이 켜져 있지 않습니다. 예시 시각으로 실제 일정을 등록하지 않습니다.

필요한 서버 환경변수:

| 이름 | 용도 |
| --- | --- |
| `ONESIGNAL_APP_ID` | 웹 푸시 앱 ID(공개 가능) |
| `ONESIGNAL_REST_API_KEY` | 서버 발송 비밀키 |
| `ONESIGNAL_IDENTITY_PRIVATE_KEY` | OneSignal Identity Verification ES256 개인키(서버 전용) |
| `SCHEDULER_SECRET` | 분 단위 스케줄러 호출 인증 비밀값 |
| `PUBLIC_SITE_URL` | 실제 HTTPS 앱 주소 |

OneSignal 대시보드에 정확한 HTTPS origin과 서비스워커 `/OneSignalSDKWorker.js`, scope `/push/`를 설정하고 Token Identity Verification을 활성화합니다. 사용자가 버튼을 눌렀을 때만 권한을 요청하고 JWT로 로그인 사용자를 구독과 연결합니다. iOS 16.4 이상에서는 홈 화면에 추가한 웹앱에서 허용해야 합니다.

허가된 외부 스케줄러가 매분 `POST /api/notifications/dispatch`를 호출하며 `Authorization: Bearer <SCHEDULER_SECRET>`를 사용하도록 연결합니다. **비공개 Sites에는 플랫폼의 별도 서비스 접근 인증도 필요합니다.** 인증을 위해 사이트 공개 범위를 바꾸지 마세요. 현재 앱은 스케줄러를 자동 등록하지 않으며 최근 heartbeat가 실제로 들어와야 연결됨으로 표시합니다.

일정은 사용자별 한 행으로 교체합니다. 한국 시간 요일·시각을 검사하고 당일 발송 키와 OneSignal idempotency 키를 재사용하여 일정 변경/재시도 중복을 방지합니다. 제공처 접수와 기기 수신은 구분됩니다. 정확한 휴대폰 전달 시각은 OS·네트워크에 영향을 받습니다.

공식 문서:
- https://documentation.onesignal.com/docs/en/web-push-setup
- https://documentation.onesignal.com/docs/en/identity-verification
- https://documentation.onesignal.com/reference/push-notification

## 실제 예약

현재 예약 제휴 권한이나 제공처 API는 연결되지 않았습니다. 실제 자동예약 버튼이나 확정 응답을 만들어내지 않습니다. `api/reservations`는 미연결을 반환합니다. 공식/허가된 제공처를 확보한 뒤 좌석 재조회, 제공처 idempotency와 상태 조회를 구현하고 계약 테스트를 통과시켜야 실제 예약 기능을 활성화할 수 있습니다. 주소만 확인된 경우에는 예약 페이지 열기만 제공할 수 있습니다.

## 검증 범위

Node 테스트는 추천 필터, 프로필 격리, 한국 시각, 모의 예약, API 인증·비밀값 비노출, D1 SQL을 실제 SQLite 메모리 DB로 실행한 일정 교체·재시도·중복 방지를 검증합니다. 모의 테스트 외에 실제 키로 동대입구 주변 구글 식당 및 카카오 실제 경로를 조회하고 최대 30곳 추천와 모바일 화면을 확인했습니다. 사진 기능은 사용자 요청에 따라 제거했습니다. 실제 예약·정기 알림은 실행하지 않았습니다.
