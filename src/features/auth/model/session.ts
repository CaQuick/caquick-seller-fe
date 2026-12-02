import { router } from 'expo-router';

import {
  ApiError,
  type CredentialSession,
  type ForbiddenCode,
  isForbiddenCode,
  isTransientError,
  refreshOnce,
  registerSessionHooks,
  sellerAuthApi,
  usesRefreshCookie,
} from '@/shared/api';
import { showToast } from '@/shared/ui';

import { AUTH_COPY, SESSION_ENDED } from './messages';
import { useSessionStore } from './session-store';
import {
  clearRefreshToken,
  readRefreshToken,
  saveRefreshToken,
  withRefreshLock,
} from './session-token';

async function persist(res: CredentialSession): Promise<void> {
  // 웹 응답에는 토큰이 없다 — 쿠키로 받았다
  if (res.refreshToken) await saveRefreshToken(res.refreshToken);
  useSessionStore.getState().setSession(res);
}

let ending: Promise<void> | null = null;

/**
 * 기기의 세션 흔적을 지운다(저장한 refresh 토큰 → 스토어 순, 스토어가 비면 루트가 ws·캐시를 정리한다).
 * 동시에 여러 403이 와도 정리·안내는 한 번이고, 이미 끝난 세션이면 안내를 반복하지 않는다.
 */
function endSession(notice?: string): Promise<void> {
  ending ??= (async () => {
    const notify = notice !== undefined && useSessionStore.getState().status !== 'anonymous';
    await clearRefreshToken();
    useSessionStore.getState().clear();
    if (notify) showToast.error(notice);
  })().finally(() => {
    ending = null;
  });
  return ending;
}

function noticeFor(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || !isForbiddenCode(error.code)) return undefined;
  return error.code === 'PASSWORD_CHANGE_REQUIRED' ? undefined : SESSION_ENDED[error.code];
}

/** 액세스 토큰(JWT)의 계정 id(`sub`). 읽지 못하면 null */
function accountOf(token: string | null): string | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as {
      sub?: unknown;
    };
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

/** 웹 탭들은 refresh 쿠키를 나눠 쓴다 — 다른 탭이 다른 계정으로 로그인하면 이 탭의 refresh가 그 계정 토큰을 받는다 */
function switchedAccount(next: string): boolean {
  const prev = accountOf(useSessionStore.getState().accessToken);
  const now = accountOf(next);
  return prev !== null && now !== null && prev !== now;
}

async function refresh(): Promise<boolean> {
  // 끝난 세션은 로그인으로만 다시 연다 — 늦게 온 401이 쿠키(다른 탭이 바꾼 계정)로 세션을 되살리지 않는다
  if (useSessionStore.getState().status === 'anonymous') return false;
  const refreshToken = await readRefreshToken();
  // 웹은 쿠키가 있는지 JS가 알 수 없어 서버에 물어본다
  if (!refreshToken && !usesRefreshCookie()) {
    useSessionStore.getState().clear();
    return false;
  }
  try {
    const res = await withRefreshLock(() => sellerAuthApi.refresh(refreshToken));
    // 옛 계정의 소켓·캐시 위에 새 계정 토큰을 얹지 않는다 — 이 탭 세션을 끝내 루트가 정리하게 한다
    if (switchedAccount(res.accessToken)) {
      await endSession(AUTH_COPY.accountSwitched);
      return false;
    }
    await persist(res);
    return true;
  } catch (e) {
    // 네트워크·서버 장애는 세션이 끝난 게 아니다 — 토큰을 남겨 다시 시도한다
    if (isTransientError(e)) return false;
    // iOS 재설치 뒤 남은 토큰처럼 BE가 모르는 값, 정지된 계정은 지운다
    await endSession(noticeFor(e));
    return false;
  }
}

/** FORBIDDEN 코드별 처리 — 요청 계층이 응답당 한 번 부른다 */
function onForbidden(code: ForbiddenCode): void {
  if (code === 'PASSWORD_CHANGE_REQUIRED') {
    useSessionStore.setState({ mustChangePassword: true });
    router.replace('/change-password');
    return;
  }
  void endSession(SESSION_ENDED[code]);
}

/** 요청 계층에 토큰·갱신·403 처리를 연결한다. 앱 부팅 시 1회 */
export function installSessionHooks(): void {
  registerSessionHooks({
    getAccessToken: () => useSessionStore.getState().accessToken,
    getAccessTokenExpiresAt: () => useSessionStore.getState().expiresAt,
    refresh,
    onForbidden,
  });
}

export type BootResult = 'ready' | 'offline';

/**
 * 세션을 확정한다: refresh 1회(앱은 저장된 토큰, 웹은 쿠키) → 변경 강제가 아니면 계정 조회(loadMe).
 * 네트워크·서버 장애면 토큰을 남긴 채 'offline'을 돌려주고, 다시 부르면 끝난 단계는 건너뛴다.
 */
export async function bootstrap(loadMe: () => Promise<unknown>): Promise<BootResult> {
  const session = () => useSessionStore.getState();
  if (session().status === 'unknown') await refreshOnce();
  if (session().status === 'unknown') return 'offline';
  if (session().status === 'authenticated' && !session().mustChangePassword) {
    try {
      await loadMe();
    } catch (e) {
      // 403·401은 요청 계층이 세션을 정리했다. 장애만 다시 시도 대상이다
      if (isTransientError(e)) return 'offline';
    }
  }
  return 'ready';
}

export async function login(username: string, password: string): Promise<void> {
  await persist(await sellerAuthApi.login({ username, password }));
}

type BeforeLogout = () => Promise<void> | void;
const beforeLogout: BeforeLogout[] = [];

/** 서버 세션을 끝내기 전에 부를 정리(푸시 토큰 해제 등)를 등록한다. 반환 함수로 등록을 푼다 */
export function onBeforeLogout(fn: BeforeLogout): () => void {
  beforeLogout.push(fn);
  return () => {
    const i = beforeLogout.indexOf(fn);
    if (i >= 0) beforeLogout.splice(i, 1);
  };
}

/**
 * 등록 순서대로 정리 → 서버 세션 종료 → 로컬 정리. 앱은 서버가 실패해도 로컬을 비운다.
 * 웹은 서버만 쿠키를 지울 수 있어, 장애로 못 지우면 세션을 남긴 채 던진다 — 로컬만 비우면 새로고침에 다시 로그인된다
 */
export async function logout(): Promise<void> {
  for (const fn of [...beforeLogout]) {
    try {
      await fn();
    } catch {
      // 정리 실패가 로그아웃을 막지 않는다
    }
  }
  const refreshToken = await readRefreshToken();
  try {
    // 웹은 쿠키로 서버 세션을 폐기하고 BE가 쿠키를 지운다
    if (refreshToken || usesRefreshCookie())
      await withRefreshLock(() => sellerAuthApi.logout(refreshToken));
  } catch (e) {
    // 401(이미 끝난 세션) 등은 로컬만 비우면 된다
    if (usesRefreshCookie() && isTransientError(e)) throw e;
  }
  await endSession();
}

/** 성공하면 BE가 기존 토큰을 전부 무효화하므로 로컬도 비운다 — 호출자가 로그인 화면으로 보낸다 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await sellerAuthApi.changePassword({ currentPassword, newPassword });
  await endSession();
}
