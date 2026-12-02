import { type QueryClient, type QueryKey } from '@tanstack/react-query';
import { type Client, createClient } from 'graphql-ws';
import { AppState, type NativeEventSubscription, Platform } from 'react-native';

import { type TypedDocumentString } from '@/graphql/generated/graphql';
import { env } from '@/shared/config/env';

import { ApiError } from './errors';
import { toApiError } from './graphql-client';
import { getSessionHooks, refreshOnce } from './session';

const BASE_DELAY_MS = 1_000;
const MAX_DELAY_MS = 30_000;
const JITTER_MS = 1_000;
const KEEP_ALIVE_MS = 15_000;
/** 만료가 이보다 가까운 토큰으로는 붙지 않는다 — 선제 갱신(만료 60초 전)과 같은 간격 */
const TOKEN_MIN_TTL_MS = 60_000;
/** 다시 건 구독이 이 안에 또 인증 실패면 토큰으로 풀리지 않는 문제다 — 더 걸지 않는다 */
const AUTH_RETRY_WINDOW_MS = 60_000;
/** graphql-ws 4401 Unauthorized(치명, 재시도 없음)·4403 Forbidden(재시도) — 둘 다 토큰을 갈아야 한다 */
const AUTH_CLOSE_CODES = new Set([4401, 4403]);

/** 1s·2s·4s…30s 상한 + 1s 안 지터. 테스트는 random을 주입한다 */
export function retryDelayMs(retries: number, random: () => number = Math.random): number {
  return Math.min(BASE_DELAY_MS * 2 ** retries, MAX_DELAY_MS) + Math.floor(random() * JITTER_MS);
}

function closeCode(event: unknown): number | null {
  return typeof event === 'object' && event !== null && 'code' in event ? Number(event.code) : null;
}

export function isAuthClose(event: unknown): boolean {
  const code = closeCode(event);
  return code !== null && AUTH_CLOSE_CODES.has(code);
}

let client: Client | null = null;
let appState: NativeEventSubscription | null = null;
/** 지금 소켓이 connection_init에 실은 토큰(소켓이 없으면 undefined). 서버는 구독마다 이 토큰으로 인증한다 */
let socketToken: string | null | undefined;
const reconnectListeners = new Set<() => void>();

/**
 * 웹 소켓이 끊겼다 다시 붙으면 그 사이 놓쳤을 이벤트에 기대는 쿼리를 다시 불러온다. 반환 함수로 등록을 푼다.
 * 앱은 포그라운드 복귀마다 다시 붙고 포커스 재조회가 대신하므로 등록하지 않는다.
 */
export function invalidateOnReconnect(
  queryClient: QueryClient,
  queryKeys: readonly QueryKey[],
): () => void {
  if (Platform.OS !== 'web') return () => undefined;
  const listener = () => {
    for (const queryKey of queryKeys) void queryClient.invalidateQueries({ queryKey });
  };
  reconnectListeners.add(listener);
  return () => reconnectListeners.delete(listener);
}

/**
 * 웹은 숨은 탭·잠든 PC에서 토큰이 만료된 채 다시 붙는다. 서버는 그 연결을 받고 구독마다 거절하므로 붙기 전에 갱신한다.
 * 갱신이 실패해도 던지지 않는다 — connectionParams가 던지면 graphql-ws는 모든 구독을 치명 오류로 끝낸다.
 */
async function connectionToken(): Promise<string | null> {
  const { getAccessToken, getAccessTokenExpiresAt } = getSessionHooks();
  const expiresAt = getAccessTokenExpiresAt();
  const expiring = expiresAt !== null && expiresAt - Date.now() < TOKEN_MIN_TTL_MS;
  if (Platform.OS === 'web' && getAccessToken() && expiring) await refreshOnce().catch(() => false);
  return getSessionHooks().getAccessToken();
}

/**
 * 앱 전체가 쓰는 graphql-ws 클라이언트 1개. lazy라 구독이 생길 때 연결하고 마지막 구독이 끝나면 닫는다.
 * connectionParams가 함수라 재연결마다 현재 토큰이 들어간다. 앱은 포그라운드 복귀 시 죽은 소켓을 끊어 재연결을 유도한다.
 */
export function getWsClient(): Client {
  if (client) return client;
  let connections = 0;
  client = createClient({
    url: env.wsUrl,
    lazy: true,
    connectionParams: async () => {
      socketToken = await connectionToken();
      return socketToken ? { authorization: `Bearer ${socketToken}` } : {};
    },
    shouldRetry: () => true,
    retryAttempts: Number.POSITIVE_INFINITY,
    retryWait: (retries) => new Promise((resolve) => setTimeout(resolve, retryDelayMs(retries))),
    keepAlive: KEEP_ALIVE_MS,
    on: {
      // 첫 연결 뒤의 connected는 끊겼다 다시 붙은 것이다
      connected: () => {
        if (connections++ > 0) reconnectListeners.forEach((fn) => fn());
      },
      closed: (event) => {
        socketToken = undefined;
        if (isAuthClose(event)) void refreshOnce();
      },
    },
  });
  // 브라우저는 숨은 탭에서도 소켓을 유지하고, 끊기면 위 재시도가 붙는다 — 탭이 보일 때마다 끊으면 그 사이 이벤트를 놓친다
  if (Platform.OS !== 'web')
    appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') client?.terminate();
    });
  return client;
}

/** 로그아웃·테스트용. 열린 구독을 모두 끝내고 다음 getWsClient가 새로 만든다. */
export function disposeWsClient(): void {
  void client?.dispose();
  appState?.remove();
  client = null;
  appState = null;
  socketToken = undefined;
}

export interface SubscriptionSink<T> {
  next: (data: T) => void;
  error?: (error: unknown) => void;
  complete?: () => void;
}

/** 열린 소켓은 연결 때 실은 토큰으로 구독을 인증한다 — 갱신한 토큰을 쓰려면 다시 붙어야 한다(다른 구독은 graphql-ws가 다시 건다) */
function reconnectIfStale(): void {
  if (socketToken !== undefined && socketToken !== getSessionHooks().getAccessToken())
    client?.terminate();
}

/**
 * 구독 1건. 반환값을 부르면 끊는다. 결과의 errors[]는 ApiError로 바꿔 sink.error에 준다.
 * 인증 실패(구독 결과의 UNAUTHENTICATED, 4401·4403 종료)면 refresh 뒤 같은 구독을 다시 건다.
 * 세션이 끝났거나 다시 건 구독이 곧바로 또 거절되면 멈추고 sink.error를 부른다. 캐시 갱신·워터마크 비교는 호출한 feature의 몫.
 */
export function subscribe<TResult, TVariables>(
  document: TypedDocumentString<TResult, TVariables>,
  variables: TVariables | undefined,
  sink: SubscriptionSink<TResult>,
): () => void {
  const payload = {
    query: document.toString(),
    variables: variables as Record<string, unknown> | undefined,
  };
  let stop: (() => void) | null = null;
  let disposed = false;
  let retriedAt: number | null = null;

  const reauthenticate = async (attempt = 0): Promise<void> => {
    if (disposed) return;
    const ok = await refreshOnce().catch(() => false);
    if (disposed) return;
    if (ok) {
      reconnectIfStale();
      retriedAt = Date.now();
      start();
    } else if (!getSessionHooks().getAccessToken()) {
      sink.error?.(new ApiError('세션이 만료되었습니다.', 'UNAUTHENTICATED', null, 401));
    } else {
      // 네트워크·서버 장애로 못 갱신했다 — 세션은 살아 있어 소켓 재연결과 같은 간격으로 다시 시도한다
      setTimeout(() => void reauthenticate(attempt + 1), retryDelayMs(attempt));
    }
  };

  const onAuthFailure = (error: unknown) => {
    if (retriedAt !== null && Date.now() - retriedAt < AUTH_RETRY_WINDOW_MS) sink.error?.(error);
    else void reauthenticate();
  };

  function start() {
    // 다시 걸면 앞선 시도의 늦은 콜백(complete 등)은 sink에 닿지 않는다
    let live = true;
    const unsubscribe = getWsClient().subscribe<TResult>(payload, {
      next: (result) => {
        if (!live) return;
        if (!result.errors?.length) {
          if (result.data) sink.next(result.data);
          return;
        }
        const error = toApiError(result.errors, 200);
        if (!error.isUnauthenticated) return sink.error?.(error);
        // BE는 만료 토큰의 연결도 받고, 구독마다 UNAUTHENTICATED + complete로 거절한다
        live = false;
        unsubscribe();
        onAuthFailure(error);
      },
      error: (error) => {
        if (!live) return;
        if (!isAuthClose(error)) return sink.error?.(error);
        live = false;
        onAuthFailure(error);
      },
      complete: () => {
        if (live) sink.complete?.();
      },
    });
    stop = () => {
      live = false;
      unsubscribe();
    };
  }

  start();
  return () => {
    disposed = true;
    stop?.();
  };
}
