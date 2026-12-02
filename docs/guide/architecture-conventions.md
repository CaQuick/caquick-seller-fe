# 아키텍처와 컨벤션

케이퀵 판매자 앱의 구조와 규칙입니다. 결정의 배경은 [decisions.md](./decisions.md)에 있습니다. 이 문서는 "왜"를 적고, 도구가 강제하는 것은 도구 이름을 함께 적습니다.

## 1. 큰 그림

```
케이퀵 판매자 앱(iOS·Android·웹, Expo SDK 57)
  ├─ GraphQL·REST ──────────> api.caquick.com (caquick-be)
  ├─ graphql-ws 구독 ───────> wss://api.caquick.com/graphql
  ├─ 이미지 PUT ────────────> S3 presigned URL (BE가 서명)
  ├─ 푸시 수신(앱) <──────── Expo Push Service <── BE worker
  ├─ OTA 번들(앱) <───────── EAS Update (production 채널)
  └─ 웹 정적 파일 <───────── seller.caquick.com (맥미니 nginx ← Cloudflare 터널)
```

- 앱 1개에 서버 코드가 없습니다. 데이터는 전부 백엔드의 판매자 API에서 오고, 네이티브 코드는 CNG로 빌드 시점에 생성합니다(`ios/`·`android/` 미커밋).
- 웹은 같은 코드의 `expo export --platform web` 산출물입니다(react-native-web). 화면은 폰 화면 그대로이고 PC에서는 가운데 폰 폭 열로 보입니다(D85). 푸시와 OTA는 웹에 없습니다(§4, D98).
- 백엔드 계약의 정본은 caquick-be의 SDL입니다. 이 레포는 그 스냅샷(`schema/schema.graphql`)을 커밋하고 codegen으로 타입을 만듭니다.
- 역할 분리
  - `app/`: 라우트만. 화면 조립은 feature의 `ui/`가 맡습니다.
  - `src/features/*`: 도메인별 API 문서·상태·화면.
  - `src/shared/*`: 클라이언트·세션·토큰·공용 UI. 도메인을 모릅니다.

## 2. 파일 배치와 의존 방향 (ESLint `boundaries`)

```
app/                       expo-router 파일 라우트. 얇게. spec 금지(typed routes가 빈 router.d.ts를 만드는 버그)
  _layout.tsx              Providers(GestureHandlerRoot·QueryClient·BottomSheetModal·Toaster)·폰트·세션 부팅·Updates·웹 폰 폭 열(PhoneColumn)
  (auth)/                  login·change-password
  (app)/                   세션 가드 + 루트 Stack
    (tabs)/                홈·주문·상품·채팅·매장 (탭 안에 Stack을 두지 않습니다)
    orders/·products/·chats/·store/·settings/   상세 화면은 루트 Stack에 둡니다
src/
  features/<area>/         auth·home·orders·products·chats·store·reviews·settings·push·uploads
    api/                   graphql() 문서 + 쿼리 키·queryOptions 팩토리
    model/                 zustand 스토어·zod 스키마·순수 로직
    ui/                    화면 조립 컴포넌트와 부품
    index.ts               밖에 내놓는 것만
  shared/
    api/                   errors·graphql-client·headers(X-Client·usesRefreshCookie)·online·ping·rest-client·session·ws-client
    ui/                    Button·TextField·Sheet·Screen·PhoneColumn·TimeRow·toast·webInputStyle 같은 공용 부품
    lib/                   kst·format·josa·zod-locale·upload·upload-file·screen-width·web-fonts·before-unload·browser-notification·cn
    config/                env.ts(EXPO_PUBLIC_*)·tokens.ts(색·간격·반경·자간)
  graphql/generated/       codegen 산출물(커밋)
  test/                    setup·mocks·msw·render·browser(DOM 흉내)
public/                    웹 문서 템플릿 index.html(noindex)·robots.txt
infra/                     맥미니 릴리즈 안내·웹 이미지 nginx 설정·compose·배포 스크립트
```

- **shared → features 금지.** 공용이 도메인을 알면 공용이 아닙니다.
- **feature 간 import는 대상 `index.ts`로만.** 내부 경로를 파고들면 lint가 막습니다.
- **`app/`은 얇게.** 파라미터 파싱과 feature `ui/` 호출까지만 하고, 문서·상태를 두지 않습니다. 동적 경로는 문자열이 아니라 `href={{ pathname: '/orders/[id]', params: { id } }}` 객체로 씁니다.
- **탭 안에 중첩 Stack을 두지 않습니다.** iOS Release 빌드가 스플래시에서 멈추는 미해결 버그(expo/expo#47687) 때문에 상세 화면은 `(tabs)` 밖 루트 Stack에 둡니다.
- 규칙은 `eslint.config.mjs`의 `boundaries/dependencies`가 강제합니다. 규칙을 고치면 위반 예시로 실제로 걸리는지 확인합니다(현재 코드가 통과한다는 것은 증거가 아닙니다).
- **플랫폼 파일**: 웹 구현이 통째로 다르거나 네이티브 모듈을 웹 번들에서 빼야 하면 같은 이름의 `*.web.ts(x)`를 옆에 둡니다(예 `session-token.web.ts`, `upload-file.web.ts`, `toast.web.tsx`, `use-push-notifications.web.ts`). 몇 줄 차이는 `Platform.OS === 'web'` 분기로 두고, 웹 번들에서는 이 분기가 접힙니다.
  - import는 확장자 없이 씁니다. Metro는 웹 번들에서 `.web` 파일을 고르고, tsc는 네이티브 파일로 해석합니다. 그래서 두 파일의 export 이름과 시그니처를 같게 두고, 웹 파일은 필요한 타입을 네이티브 파일에서 가져옵니다.
  - jest-expo는 네이티브(iOS)로 resolve하므로 웹 파일은 spec에서 `./x.web`으로 직접 import해 검사합니다(§7).
- `no-restricted-imports`가 두 가지를 더 막습니다.
  - `@react-native-async-storage/async-storage`: 임시저장 초안(`features/products`) 전용. 토큰·세션은 `expo-secure-store`(웹은 HttpOnly 쿠키, §4).
  - `react-native`의 `SafeAreaView`: deprecated라 `react-native-safe-area-context` 훅을 씁니다.

## 3. 데이터 계층

- **문서**는 feature 안 `api/*.ts`에서 `graphql()`(codegen client-preset, `documentMode: string`) 호출로 씁니다. 이름은 `Seller<Area><동사>`(예 `SellerOrdersList`, `SellerUpdateOrderStatus`). `app/`과 스펙 파일의 문서는 codegen 대상이 아닙니다.
- **스키마 스냅샷**은 `schema/schema.graphql`입니다. BE SDL이 바뀌면 `pnpm schema:pull [ref]`(기본 `develop`, `BE_DIR`로 로컬 체크아웃) 뒤 `pnpm codegen`을 돌리고 산출물을 커밋합니다. CI는 `codegen:check`로 신선도만 검사하고, BE와의 drift는 advisory입니다.
- **요청**은 `gqlRequest(Document, variables)`(`@/shared/api`) 하나로. 인증 헤더·`X-Client: mobile`·401 갱신·403 분기·에러 정규화(`ApiError`)를 여기서 끝냅니다. REST는 `authRequest`. 웹은 `X-Client`를 보내지 않습니다(`usesRefreshCookie()`, §4).
- **쿼리 키**는 feature별 팩토리(`ordersKeys.list(filters)`, `ordersKeys.detail(id)`)로만 만듭니다. 문자열 리터럴 키는 쓰지 않습니다.
- **mutation 뒤**에는 그 feature의 list·detail 키를 invalidate합니다. 낙관적 업데이트는 쓰지 않습니다. 서버 결과가 진실입니다.
  - 예외(D49): 노출 스위치처럼 즉시 피드백이 필요한 토글과 조작마다 바로 저장하는 옵션 편집기는 화면을 먼저 바꾸고, 실패하면 되돌린 뒤 토스트를 띄웁니다. 노출 스위치는 `onMutate`에서 관련 쿼리를 cancel하고 스냅샷을 잡아 캐시를 고치고, `onError`에서 스냅샷으로 되돌리며, `onSettled`에서 invalidate합니다. 옵션 편집기는 요청이 도는 동안 서버 값으로 덮지 않고, 실패하면 캐시의 서버 값으로 되돌립니다.
  - 채팅 전송은 캐시를 미리 고치지 않고 화면 로컬의 '보내는 중' 버블로 보여 준 뒤 응답 메시지로 바꿉니다.
- **구독**은 `subscribe(Document, variables, sink)`(`@/shared/api`)를 feature 훅의 `useEffect`에서 부르고 해제 함수를 그대로 돌려줍니다. shared는 연결·재인증(§4)만 맡고, 캐시 갱신과 워터마크 비교는 구독하는 feature의 `model/`에 순수 함수로 둡니다.
  - 주문: `orderId`별 `updatedAt`(`createOrderWatermark` — `orders/model/order-updates.ts`, `home/model/home.ts`).
  - 대화: `(lastMessageAt, sellerLastReadAt)` 사전식(`chats/model/conversation-merge.ts`). 로컬에서 읽음 처리한 뒤 도착한 이벤트의 `unreadCount`는 로컬 `sellerLastReadAt`이 더 크면 0으로 봅니다.
  - 워터마크는 구독 인스턴스마다 새로 만들고 feature끼리 공유하지 않습니다. 같은 `sellerOrderUpdated`를 홈·주문 목록·전역 새 주문 알림이 각자 구독합니다.
- **RN 배선**: `onlineManager`는 네트워크 상태, `focusManager`는 AppState, 화면 포커스 refetch는 `useFocusEffect`로 잇습니다.
  - 웹의 AppState는 탭 가시성을 따르므로 탭으로 돌아오면 같은 재조회가 돕니다. 웹에는 당겨서 새로고침 UI가 없고, 구독과 이 재조회가 대신합니다.
  - 웹은 구독 소켓이 끊겼다 다시 붙으면 루트가 넘긴 주문·홈·채팅 키를 무효화해 그 사이 놓친 이벤트를 따라잡습니다(`invalidateOnReconnect`, D91).
- **목록**은 커서 방식(`items · totalCount · hasMore · nextCursor`)이 기본이고 무한 스크롤로 이어 붙입니다. 필터는 화면 상태(zustand 또는 로컬 state)에 둡니다.
- **ID**는 문자열 그대로 씁니다. `"0"`·빈 문자열을 truthy 검사로 버리지 않습니다.
- **날짜**는 표시·입력 KST, 전송 ISO(UTC)입니다. `shared/lib/kst.ts`가 UTC+9 산술로 처리하고 `Intl`을 쓰지 않습니다(Hermes의 플랫폼별 편차 회피). 천단위 구분도 자체 `formatNumber`입니다.
- **업로드**(`shared/lib/upload.ts`): manipulate(≤1600px, JPEG 0.85) → 파일 크기 → `sellerCreateUploadUrl` → PUT → `publicUrl`. presign이 Content-Length를 서명에 넣으므로 축소를 먼저 하고 그 결과의 크기로 presign합니다.
  - shared는 GraphQL 문서를 갖지 않으므로 presign 함수는 feature가 넣습니다: 상품 이미지 `features/uploads`의 `presignUpload`, 매장 로고 store의 `presignStoreImage`. 용도(`purpose`)도 호출한 쪽이 정합니다.
  - 파일 단계는 플랫폼 파일 `upload-file(.web).ts`입니다(D92).
    - 앱: `new File(uri)`의 `size`와 `upload(PUT)`.
    - 웹: expo-file-system `File`이 스텁이라 축소 결과(blob: URL)를 `fetch`로 Blob으로 읽어 크기를 재고, `fetch` PUT(Blob, Content-Type)으로 올립니다. 쓴 blob: URL은 읽은 직후 해제합니다.
  - 웹 매장 로고는 선택기에 자르기 화면이 없어 축소 체인에서 가운데 정사각형으로 자릅니다(`centerSquare`, D93).
  - 실패는 `ApiError`입니다: 빈 파일·5MB 초과는 `BAD_USER_INPUT`, PUT 연결 실패는 `NETWORK`, PUT 비2xx는 그 status를 담은 `INTERNAL_SERVER_ERROR`. 선택기 실패와 웹에서 열지 못한 사진은 '사진을 열 수 없습니다…' `BAD_USER_INPUT`입니다.
  - 여러 장은 장마다 따로 올립니다. 실패한 장만 '다시 올리기'가 뜨고, 초안 이미지는 재시도용 원본(`source`)을 들고 있습니다. 올리는 사이 지운 이미지에는 결과를 반영하지 않습니다.
  - 상품 이미지 상한은 6장(`MAX_IMAGES`, BE `MAX_PRODUCT_IMAGES`와 같음, D46)입니다.
- **여러 mutation을 잇는 저장**은 부분 실패를 전제로 합니다. 호출 하나가 성공할 때마다 진행을 기록하고, 다시 시도하면 끝난 호출을 건너뜁니다.
  - 상품 등록(`runCreateChain`): 숨김 상태로 생성 → 이미지 2장째부터 추가 → 카테고리 → 태그 → 옵션 그룹·아이템 → 노출. 진행(`SubmitProgress`)에 productId·추가한 이미지 수·그룹/아이템 key별 서버 id를 남깁니다. 마지막에 노출하므로 중간에 멈춘 상품은 구매자에게 보이지 않고, 포기하면 만든 상품을 지웁니다(`abandonCreate`).
  - 상품 수정(`pendingSteps`): 정보·카테고리·태그 단계마다 성공한 값을 기준값에 반영하고, 실패하면 남은 차이부터 다시 계산합니다. 토스트에 멈춘 단계를 함께 알립니다.
- **기기 저장 키**는 `caquick.<이름>`입니다: SecureStore `caquick.refreshToken`(앱만), AsyncStorage `caquick.productDraft`.
  - 웹은 refresh 토큰을 저장하지 않고(HttpOnly 쿠키, §4), AsyncStorage는 브라우저 localStorage라 초안은 브라우저 1벌입니다.
  - 상품 임시저장 초안은 기기 1벌입니다(D30). 저장할 때 업로드가 끝난 이미지의 `publicUrl`만 남기고, 읽을 때 zod로 검증해 모양이 다르면(앱 버전이 바뀐 경우 포함) 버립니다.
  - 초안의 그룹·아이템·이미지 `key`는 `newKey(prefix)`로 만든 클라이언트 값이고, 등록 진행이 이 key로 서버 id를 기억합니다. 등록 중에는 key를 다시 만들지 않고, 초안을 복원하면 진행은 비웁니다. 서버 데이터를 고치는 화면(옵션 편집)은 서버 id를 key로 씁니다.

## 4. 인증

- 로그인·갱신·로그아웃·비밀번호 변경은 REST(`/auth/seller/*`)이고 나머지는 GraphQL입니다.
- 앱은 모든 요청에 `X-Client: mobile`을 보내고 쿠키는 쓰지 않습니다. 로그인 응답 바디의 `refreshToken`은 SecureStore 키 `caquick.refreshToken`에만 저장하고, accessToken은 메모리(zustand)에만 둡니다.
- **웹은 쿠키로 refresh**합니다(D88). `X-Client`를 보내지 않아 BE가 refresh 토큰을 HttpOnly 쿠키(`caquick_seller_rt`)로 주고받고, JS는 그 값을 모릅니다.
  - `/auth` REST에만 `credentials: 'include'`를 붙이고, refresh·logout은 바디 없이 보냅니다. GraphQL·WebSocket은 앱과 같이 Bearer access token입니다.
  - refresh 토큰 보관소는 플랫폼 파일입니다: 앱 `session-token.ts`(SecureStore), 웹 `session-token.web.ts`(no-op, 읽으면 `null`). `session.ts`는 이 모듈만 씁니다.
  - 웹 refresh·로그아웃은 `withRefreshLock`이 Web Locks(`caquick.refresh`) 안에서 탭 사이에 하나씩 보냅니다. 탭들이 쿠키 하나를 회전시켜, 겹치면 늦은 탭이 폐기된 쿠키로 401을 받기 때문입니다. Web Locks가 없는 브라우저는 그대로 보냅니다(D89).
  - 탭들은 refresh 쿠키를 나눠 씁니다. refresh로 받은 액세스 토큰의 계정(`sub`)이 지금 세션과 다르면(다른 탭이 다른 계정으로 로그인) 새 토큰을 받지 않고 이 탭 세션을 끝냅니다. 루트가 구독 소켓·쿼리 캐시를 비우고 로그인 화면으로 보내며 안내 토스트를 띄웁니다. 계정을 읽지 못하면 그대로 이어 씁니다(D89).
- **세션 부팅**(`features/auth/model/session.ts`): 보관소 읽기 → 없으면 anonymous(웹은 쿠키 유무를 알 수 없어 건너뜀) → `refreshOnce()` → 실패면 보관소 삭제 + anonymous. 네트워크·서버 장애면 토큰을 남기고 'offline'(다시 시도)으로 끝냅니다. iOS는 재설치 뒤에도 키체인이 남아 있어 실패 즉시 지웁니다. `mustChangePassword`는 refresh 응답으로 분기합니다(`sellerMe`는 RolesGuard에 막힙니다).
- **401·`UNAUTHENTICATED`**면 refresh 1회(동시 요청은 하나의 promise를 공유) 후 재시도하고, 실패면 로컬 세션을 지웁니다. 이미 끝난(anonymous) 세션에서는 refresh하지 않습니다. 끝난 뒤 늦게 온 401이 다른 탭이 바꾼 쿠키로 세션을 되살리지 않게, 다시 열려면 로그인합니다(D89).
- **선제 갱신**(`useProactiveRefresh`)은 만료 60초 전에 refresh합니다. 앱은 포그라운드에서만 타이머를 두고, 웹은 탭이 숨어도 둡니다(react-native-web은 숨은 탭을 background로 알리지만 브라우저는 타이머를 멈추지 않습니다).
- **403은 코드로 분기**합니다(`session.ts`의 `onForbidden(code)` 훅, 응답당 1회).
  - `PASSWORD_CHANGE_REQUIRED`: 비밀번호 변경 화면으로.
  - `ACCOUNT_NOT_ACTIVE`·`ACCOUNT_TYPE_NOT_ALLOWED`: 로컬 세션 삭제 + 토스트.
- **로그인 성공** 뒤 푸시 토큰을 등록합니다(`sellerRegisterPushToken`). **로그아웃**은 푸시 토큰 해제(best effort) → `/auth/seller/logout` → 보관소 삭제 → ws dispose → queryClient clear 순서입니다.
  - 앱은 서버 호출이 실패해도 로컬을 비웁니다.
  - 웹은 서버만 쿠키를 지울 수 있어, 일시 장애(`isTransientError`)면 세션을 남긴 채 던지고 화면이 '로그아웃하지 못했어요' 토스트를 띄웁니다. 로컬만 비우면 새로고침에 다시 로그인됩니다.
- **푸시 토큰**(`features/push`): 권한 팝업은 로그인 직후에만 띄우고, 앱 시작과 설정에서 권한을 켜고 돌아온 때는 묻지 않고 다시 등록합니다(`ensurePushToken`, 겹친 호출은 하나로). EAS `projectId`가 없으면 등록을 건너뛰고 경고 로그만 남깁니다(D48). 해제는 `onBeforeLogout` 콜백입니다. 웹은 BE `PushPlatform`에 WEB이 없어 푸시 등록·리스너를 건너뛰고 expo-notifications를 번들에 넣지 않습니다(`use-push-notifications.web.ts`·`permission.web.ts`).
- **푸시·구독 중복 제거**: 앱이 열려 있으면 같은 사건이 구독과 포그라운드 푸시로 두 번 옵니다. 시스템 배너는 끄고(D39) 인앱 토스트 하나만 띄웁니다.
  - 새 주문: `(app)` 레이아웃의 전역 구독(`useNewOrderNotices`)과 포그라운드 푸시가 모두 `notifyNewOrder(orderId)`를 부르고, 최근 orderId 50개를 기억해 먼저 온 쪽만 토스트를 띄웁니다. 구독이 끊겨 있으면 푸시가 대신 알립니다.
  - 문의: 채팅 탭과 그 대화방에서는 목록·방 구독이 화면을 갱신하므로 푸시 토스트를 띄우지 않습니다(`shouldToastMessage`, 경로 기준).
  - 캐시 무효화는 토스트 여부와 관계없이 푸시마다 합니다(`staleKeysFor`).
- **웹 알림**(D94·D95): 푸시 대신 구독으로 알리고, 판매자가 페이지를 보고 있지 않으면 브라우저 알림도 띄웁니다. Web Push는 없어 탭이 열려 있을 때만 받습니다.
  - 새 주문: 앱과 같은 `notifyNewOrder`가 토스트와 함께 브라우저 알림을 요청합니다.
  - 새 문의: 로그인 세션 동안 `sellerConversationUpdated`를 앱 전체에 겁니다. `createBuyerMessageFilter`(대화별 마지막 메시지 시각이 본 것보다 새롭고 미읽음이 1 이상)로 구매자 메시지를 골라, 푸시 수신 때와 같이 캐시를 무효화하고 토스트를 띄웁니다. 채팅 탭과 그 대화방에서는 토스트만 생략합니다.
  - 브라우저 알림(`shared/lib/browser-notification(.web).ts`)은 권한이 granted이고 페이지가 숨었거나 창 포커스가 없을 때만 띄웁니다. 누르면 창으로 돌아와 그 주문·대화로 가고(이미 그 방이면 창만), tag `order-<id>`·`chat-<id>`로 같은 대상의 앞 알림을 바꿉니다. 네이티브 짝은 no-op입니다.
  - 권한은 홈 상단 띠(미정일 때만)와 설정 알림 줄(`permission-row.web.tsx`)에서 누를 때만 묻습니다. 모바일 브라우저, Notification이 없거나 생성자가 던진 브라우저는 `unsupported`로 읽어 띠를 숨기고 미지원 문구를 보입니다.
- **비밀번호 변경 성공**은 BE가 기존 토큰을 무효화하므로 로그아웃과 같은 로컬 정리를 한 뒤 로그인 화면으로 보냅니다.
- **ws 클라이언트**(`shared/api/ws-client.ts`)는 lazy이며 `connectionParams`가 매 연결마다 새 accessToken을 넣습니다.
  - 인증 실패(close 4401·4403, 구독 결과의 `UNAUTHENTICATED`)면 refresh 뒤 같은 구독을 다시 겁니다. 서버는 연결 때 받은 토큰으로 구독을 인증하므로, 갱신 전 토큰으로 열린 소켓은 `terminate()`로 다시 붙습니다. 다시 건 구독이 1분 안에 또 거절되면 `sink.error`로 멈춥니다(D90, 앱·웹 공통).
  - 앱은 AppState가 active로 돌아오면 `terminate()`로 죽은 소켓을 끊어 재연결을 유도합니다.
  - 웹은 탭이 다시 보여도 끊지 않습니다. 브라우저는 숨은 탭에서도 소켓을 유지하기 때문입니다. 붙기 전 토큰이 60초 안에 만료되면 먼저 갱신하고, 재연결되면 `invalidateOnReconnect`로 따라잡습니다(D91).

## 5. 에러 표시

- `ApiError(message, classification, code, status)`가 유일한 에러 모양입니다. GraphQL은 `errors[0].extensions`에서, REST는 봉투에서 만듭니다.
- REST 봉투는 세 형태를 받습니다.
  - `{ code, message }`: 카탈로그 코드가 있는 도메인 오류.
  - `{ message, data: [{ field, message }] }`: 400 검증 오류. `data[]`를 폼 필드 에러로 매핑합니다.
  - 봉투가 없거나 JSON이 아닌 응답: HTTP status로 분류합니다.
- 카탈로그 코드는 한국어 문구 표(`shared/api/errors.ts`)로 매핑하고, 표에 없으면 백엔드 `message`를 그대로 씁니다. 앱에서 추가된 문구는 `ACCOUNT_NOT_ACTIVE`·`ACCOUNT_TYPE_NOT_ALLOWED`·`LOGIN_RATE_LIMITED`입니다.
- 예외: `INTERNAL_ERROR`와 코드 없는 5xx는 서버 원문일 수 있어 고정 문구로 가립니다. 코드 있는 5xx(`S3_PRESIGN_FAILED` 등)는 사용자용 문구라 그대로 씁니다.
- 네트워크 실패는 status 0 `NETWORK`로 분류하고 재시도 버튼을 보여 줍니다.
- `BAD_USER_INPUT`은 폼 상단 알림, 그 외는 토스트(앱 sonner-native, 웹 sonner)입니다. `NOT_FOUND`는 목록으로 돌려보냅니다.

## 6. UI

- **토큰은 `src/shared/config/tokens.ts` 한 곳**입니다. 색 hex는 이 파일에만 있고(`tokens.spec`이 `src`·`app` 전체를 검사), `tailwind.config.js`가 theme으로 읽습니다. NativeWind가 닿지 않는 곳(네이티브 헤더·탭바·sonner 테마·피커)은 TS에서 토큰을 직접 참조합니다.
- **NativeWind v4 + Tailwind 3.4**입니다. `className`이 무시되면 `babel.config.js`의 `jsxImportSource: 'nativewind'`를 먼저 봅니다. Jest에서 className → style 변환은 신뢰하지 않고 동작·텍스트로 단언합니다.
- **라이트 전용**입니다(`userInterfaceStyle: light`, 세로 고정). 다크 토큰을 두지 않습니다.
- **둥근 사각형 반경 규칙**(D43): 시안의 둥근 사각형을 pill로 그리지 않습니다.
  - 입력·버튼·상태 칩 `radius.sm`(8), 세그먼트·검색바·필터 칩 `radius.md`(10), 카드·옵션 그룹 `radius.xl`(16), FAB `radius['2xl']`(20), 바텀시트 상단 `radius.sheet`(28).
  - `radius.full`은 아바타·점 배지처럼 원이 맞는 곳에만 씁니다.
- **자간**(D44): Pretendard 본문 기본 `letterSpacing.tight`(-0.01em), 제목은 `-0.02em`까지. RN `letterSpacing`은 px라 `tracking(size, em)`으로 변환합니다.
- **Pretendard** 정적 4종(400·500·600·700)을 네이티브는 `expo-font` 플러그인으로 빌드에 임베드합니다. 세 플랫폼 모두 family `Pretendard` + `fontWeight`로 고릅니다.
  - 웹은 플러그인이 닿지 않아 `web-fonts.web.ts`가 `pretendard` 패키지의 woff2 4종을 웹 자산으로 받아 weight별 `@font-face`(`font-display: swap`)를 head에 한 벌 넣습니다(D99).
  - 웹 font-family는 `Pretendard` 뒤에 시스템 산세리프 목록을 둡니다. `tokens.fontFamily`와 tailwind `font-sans`가 같은 `fontFamilyFor(os)`를 씁니다.
- **폰 폭 열**(D85): 웹은 루트의 `PhoneColumn`이 가운데 최대 430px(`PHONE_MAX_WIDTH`) 열을 두고 화면·시트 포털·토스터를 그 안에 담습니다. 네이티브의 `PhoneColumn`은 children을 그대로 그립니다.
  - RN `Modal`은 body로 포털되므로 모달 내용도 `PhoneColumn`으로 감쌉니다.
    - 딤을 창 전체에 깔아야 하는 시트형 모달은 시트만 `PHONE_MAX_WIDTH` 열로 좁힙니다(예 `time-picker.web.tsx`).
  - 화면 폭으로 계산할 때는 `useWindowDimensions` 대신 `useScreenWidth()`(웹은 `min(창 폭, 430)`)를 씁니다.
- **웹 입력칸**(D100): 행 안의 flex 입력에는 `webInputStyle()`을 붙입니다. 웹에서만 `minWidth: 0`을 줘 옆 요소(접미사·버튼)를 밀어내지 않게 하고, 네이티브에는 아무것도 더하지 않습니다. 테두리 색으로 포커스를 보이는 입력만 `webInputStyle(true)`로 기본 외곽선을 끕니다.
- **접근성 기본**: 터치 타깃 44pt(`size.touchTarget`), 아이콘 버튼에는 `accessibilityLabel`. 안전 영역은 `useSafeAreaInsets`.
  - react-native-web은 `hitSlop`을 무시합니다. 그래서 작은 아이콘 버튼은 패딩 + 같은 크기의 음수 마진으로 웹 클릭 영역을 24px 이상으로 넓히고, 늘어난 만큼 `hitSlop`을 줄여 네이티브 영역은 그대로 둡니다.
- **문구**는 한국어이며 feature별 상수 1곳에 둡니다. 조사는 `shared/lib/josa.ts`.
- **원격 이미지는 `expo-image`**(D51)로 그립니다. S3 직접 URL이고 CDN이 없어 디스크 캐시가 필요하므로 공용 `RemoteImage`(`shared/ui`, `cachePolicy="memory-disk"`)를 거치고, RN `Image`는 번들 로고 PNG에만 씁니다.
- 월 달력은 자체 `MonthCalendar`(`shared/ui`), 시간 선택은 `@react-native-community/datetimepicker`(`TimeRow`), 드래그 정렬은 `react-native-sortables`입니다. `react-native-calendars`는 쓰지 않아 뺐습니다(D50).
- **웹 대체 부품**(D96~D98)
  - 시간 선택: `time-picker.web.tsx`가 아래 시트 안 `<input type="time">`으로 고릅니다. step은 분 단위 × 60이고, 브라우저가 step을 강제하지 않아 완료 때 분 단위로 내립니다.
  - 토스트: `toast.web.tsx`가 원본 `sonner`로 같은 공개 API(`showToast`·`AppToaster`)를 냅니다. 바닥 거리는 두 구현이 `toast-offset.ts`를 같이 씁니다.
  - 설정 열기: react-native-web에 `Linking.openSettings`가 없어 웹은 브라우저 사이트 설정 안내 문구를 보입니다.
  - 작성 중 이탈: `useBeforeUnload(enabled)`(웹 `beforeunload`, 네이티브 no-op)를 나가면 잃는 것이 있을 때 겁니다. 리스너는 화면마다 따로 등록합니다.
    - 상품 등록 기본(초안에 입력이 있을 때)·미리보기(만들다 만 상품이 있을 때)
    - 상품 관리의 정보 수정·커스텀 문구 템플릿: `useLeaveGuard`(저장하지 않은 변경이 있을 때)
    - 비밀번호 변경(입력이 있을 때)
  - OTA: 웹은 시작 때 업데이트 확인을 건너뛰고, 설정의 업데이트 줄을 숨기고, 버전 줄을 '웹 · 1.0.0' 형태로 씁니다.
  - 원격 이미지: `RemoteImage`는 웹에서 `draggable={false}`를 넘깁니다. 기본 드래그가 시작되면 포인터가 취소돼 사진 정렬이 끊깁니다.
  - 상품 상세 갤러리(`DetailGallery`): react-native-web에는 momentum 이벤트가 없어 웹은 `onScroll`의 스크롤 위치로 현재 장을 계산합니다. 썸네일로 넘길 때는 애니메이션 없이 바로 넘깁니다(애니메이션 시작 때 온 이벤트가 이전 장을 가리켜 표시가 되돌아갑니다).
  - 채팅방 휠: inverted 목록의 휠 방향은 react-native-web의 `VirtualizedList`가 이미 되돌립니다. 이 레포 코드에서 다시 뒤집지 않고(두 번 뒤집힙니다), react-native-web을 올리다 이 보정이 빠지면 `chat-room-web-wheel.spec.ts`가 걸립니다.
  - 상품 등록 2·3단계를 기본 정보 없이 열면(새로고침·주소 입력·딥링크) `CreateFrame`이 기본 단계로 `Redirect`합니다. 빈 상품을 등록하지 않게 합니다.

## 7. 테스트

- `*.spec.ts(x)`를 소스 옆에 둡니다. `app/` 안에는 두지 않습니다(§2). `it`은 한국어 평서형입니다.
- **jest-expo** preset, 환경은 `react-native-env`(Node 기반)라 Node 24의 fetch가 MSW(`msw/node`)에 닿습니다. 앱 런타임에서는 MSW를 쓰지 않습니다.
- **RNTL 14는 전부 async**입니다: `await render(...)`, `await fireEvent.press(...)`, `await screen.findByText(...)`. 공용 렌더는 `src/test/render.tsx`(새 QueryClient·retry false·쿼리와 뮤테이션 gcTime 0·GestureHandlerRoot·BottomSheetModalProvider), 라우팅 검증은 `expo-router/testing-library`의 `renderRouter`.
- **네트워크는 MSW**로 계약 기반 mock(응답 모양은 codegen 타입을 따르고, 헬퍼는 `src/test/msw/graphql.ts`). fetch를 직접 stub하지 않습니다. `onUnhandledRequest: 'error'`.
- **네이티브 모듈 페이크**는 `src/test/mocks/index.ts`에만 둡니다(SecureStore Map·notifications·updates·file-system `File`). jest-expo가 비워 두는 것만 채우고, `afterEach`가 비웁니다.
- **웹 코드**: jest-expo는 iOS 기준으로 모듈을 고르므로 `*.web.ts(x)`는 spec에서 `./x.web`으로 직접 import합니다. 공통 파일의 웹 분기는 `jest.replaceProperty(Platform, 'OS', 'web')`로 켭니다.
  - 환경에 DOM이 없어 브라우저 전역(Notification·document·navigator 등)은 `src/test/browser.ts`가 필요한 만큼 흉내 내고, spec의 `afterEach`에서 걷습니다.
  - 웹을 바꾸면 네이티브가 그대로인지도 같이 검사합니다(예 네이티브는 `X-Client`를 보내고 SecureStore를 쓴다).
- 계층
  - `model/*.spec.ts`: 순수 로직·스토어(주력).
  - `api/*.spec.ts`: MSW 계약.
  - `ui/*.spec.tsx`: 화면 경로 1~2개.
  - `shared/api/*.spec.ts`: refresh 1회·403 분기·ws 재연결. 반증 케이스를 포함합니다.
- **검사기·게이트를 만들면 반증 케이스가 본체**입니다. 입력 공간이 열거 가능하면 `it.each` 전수 표.
- gc 타이머(기본 5분)가 남으면 단일 spec 실행에서 jest가 끝나지 않습니다. 테스트 QueryClient를 직접 만들 때도 gcTime을 0이나 `Infinity`(타이머 없음)로 둡니다.
- 커버리지 임계는 `jest.config.js`의 statements 97 · branches 92 · functions 95 · lines 97(2026-10-06 실측의 정수 내림, D45)입니다. 화면이 늘어 실측이 오르면 같은 방식으로 올립니다. codegen 산출물·`src/shared/ui`·`src/test`는 제외입니다. CI는 3샤드로 나누고 샤드별 임계를 끈 뒤 `scripts/merge-coverage.ts`가 합친 결과로 검사합니다(샤드 하나는 일부 커버리지만 가집니다).

## 8. 명령어와 게이트

```bash
pnpm validate          # lint → typecheck → codegen:check → knip → test:cov → expo-doctor → expo export. pre-push와 동일, --no-verify 금지
pnpm start             # Metro(localhost:8081). 세션 끝에 종료
pnpm schema:pull [ref] # BE SDL 스냅샷 갱신(기본 develop). BE_DIR=../caquick-be 로 로컬 체크아웃 사용
pnpm codegen           # 스냅샷 + 문서 → src/graphql/generated (커밋 대상)
```

- CI(`pr-check.yml`, ubuntu)는 잡을 나눠 병렬로 돕니다. 필수 체크 `check`는 아래 잡이 모두 `success`인지 집계합니다(건너뜀·취소도 실패).
  - `lint`
  - `static`: typecheck → `codegen:check` → `knip` → `expo-doctor` → `expo export`(Metro 번들이 iOS·Android·웹 세 플랫폼에서 만들어지는지)
  - `test (1~3/3)`: jest `--shard`, `--json` 보고서를 아티팩트로 넘깁니다
  - `coverage-report`: 샤드가 전부 success인지 확인 → 보고서 병합·임계 판정 → Codecov(토큰 있을 때) → PR 댓글
- 필수 status check(Terraform ruleset): `check` · `pr-title` · `coverage-report` · `Analyze (javascript-typescript)`. 사람 승인은 없고 봇 리뷰(Codex)가 실질 게이트이며 절차는 BE와 같습니다(CodeRabbit은 BE 전용, D56).
- `release.yml`(맥미니 `macmini-seller`, 단일 잡)은 `main`의 CI 성공 뒤에 돕니다.
  1. main 끝 커밋인지 확인하고 호스트 락을 잡습니다.
  2. 도구 점검 → `pnpm install` → (롤백 입력이면 `eas update:republish` 후 종료).
  3. 시크릿 유무로 submit 가능 여부를 정하고, 플랫폼별 `eas fingerprint:generate`로 hash를 얻습니다.
  4. 원장 태그 `shipped/<platform>/<hash>`(제출 완료) 또는 `built/<platform>/<hash>`(아티팩트만)가 없으면 `nice`로 `eas build --local`을 돌리고, 시크릿이 있으면 `eas submit --path`로 올린 뒤 태그를 push합니다.
  5. `eas update --channel production`을 플랫폼별로 발행합니다. fingerprint가 그대로인 플랫폼은 항상, 바뀐 플랫폼은 빌드 성공 뒤에만. 응답의 `runtimeVersion`이 hash와 다르면 잡을 실패시킵니다.
  6. 아티팩트 업로드(14일) → 시크릿 정리 → 락 해제 → Discord.
- **fingerprint 계산과 production 채널 발행은 맥미니에서만** 합니다. 호스트 OS에 따라 값이 달라질 수 있어 다른 곳에서 발행하면 기기가 영영 업데이트를 못 받는 경우가 생깁니다. `preview` 채널은 로컬에서 자유입니다.
- 원장 태그는 로컬 빌드의 유일한 기록이므로 삭제하지 않습니다.
- 웹은 이미지로 따로 나갑니다(D101·D102). 절차는 [infra/README.md](../../infra/README.md#웹)의 웹 절에 있습니다.
  - `Web Image`(`web-image.yml`): `main`의 CI 성공 뒤 GitHub `ubuntu-24.04-arm` 러너가 nginx 이미지 `ghcr.io/caquick/caquick-seller-web:<sha>`를 빌드해 push합니다. PR에서는 빌드만 합니다.
  - `Web Deploy`(`web-deploy.yml`): `Web Image` 성공 뒤 맥미니 `macmini-seller`(Environment `production`)가 컨테이너 `caquick-seller-web`을 교체합니다. `main` 끝 sha의 이미지만 자동 배포하고, 롤백은 수동 실행에 이전 sha를 넣습니다.
  - `release.yml`과 같은 러너라 네이티브 빌드가 도는 릴리즈에서는 웹 배포가 그 뒤로 줄을 섭니다.
- 커밋은 Conventional Commits + 한국어 본문(commitlint), 브랜치는 `<type>/<대상>`. PR 본문에 `## 플랜 대조` 표를 넣습니다.

## 9. 운영 호스트 보호

맥미니는 BE 운영 컨테이너가 도는 호스트입니다. 이 레포의 무거운 작업은 전부 그 위에서 돌므로 아래를 지킵니다.

- **Metro는 세션 끝에 종료**합니다. `pnpm start`를 띄운 채 두지 않고, 로컬 BE(`nest watch`)도 같이 내립니다.
- **네이티브 빌드는 main 머지 때만** 합니다(`release.yml`, `concurrency: seller-release`). 훅이나 PR 검사에 빌드를 넣지 않고, 사람이 맥미니에서 `eas build --local`을 손으로 돌리지 않습니다. 웹 이미지는 GitHub 러너가 만들고 맥미니는 pull·교체만 합니다. 로컬 점검으로 `docker build`를 돌릴 때도 `run-locked.sh` 안에서 돌립니다.
- **호스트 락**(`scripts/host-lock.mjs`): BE jest와 같은 규약으로 `127.0.0.1:47391`을 exclusive listen한 쪽이 보유자입니다. 빌드 잡은 시작 때 `acquire`로 잡고 `always()` 단계에서 놓습니다. 프로세스가 어떻게 끝나든 OS가 포트를 풀어 고아 락이 남지 않습니다. 사람이 돌리는 `pnpm install`·jest·`expo export`도 `~/caquick-wt/run-locked.sh <명령>`으로 같은 락 안에서 돌립니다.
- 빌드는 `nice -n 15`, Gradle은 데몬 끄기·워커 4·힙 3g(`GRADLE_OPTS`), 잡 `timeout-minutes: 120`. 로컬 jest 워커는 4개(`jest.config.js`, CI는 기본값).
- 서명 자산·시크릿은 잡 안에서 복원하고 `always()`로 지웁니다. 레포에는 `.gitignore`의 서명 자산 패턴으로 막혀 있습니다.

## 출처

- [docs/guide/decisions.md](./decisions.md) D1~D57·D84~D104
- 관리자 FE `caquick-admin-fe`의 `docs/guide/architecture-conventions.md`(§2~§5·§7·§8의 골격)
- Expo: [Local builds](https://docs.expo.dev/build-reference/local-builds/) · [Runtime versions](https://docs.expo.dev/eas-update/runtime-versions/) · [Typed routes](https://docs.expo.dev/router/reference/typed-routes/) · [expo-router #47687](https://github.com/expo/expo/issues/47687) · [expo-router #50309](https://github.com/expo/expo/issues/50309)
- [RNTL v14 migration](https://oss.callstack.com/react-native-testing-library/docs/start/migration-v14) · [MSW React Native](https://mswjs.io/docs/integrations/react-native/) · [Hermes Intl APIs](https://github.com/facebook/hermes/blob/main/doc/IntlAPIs.md)
- BE `src/test/jest-host-lock.ts`(호스트 락 규약)
