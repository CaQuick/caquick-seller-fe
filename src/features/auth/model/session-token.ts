import * as SecureStore from 'expo-secure-store';

/** 앱의 refresh 토큰 보관소. 웹은 BE가 HttpOnly 쿠키로 들고 있어 session-token.web.ts가 비어 있다 */
export const REFRESH_TOKEN_KEY = 'caquick.refreshToken';

// 키스토어가 손상되면 읽기·삭제가 계속 던진다 — 토큰이 없는 것으로 보고 로그인부터 다시 하게 한다
export const readRefreshToken = (): Promise<string | null> =>
  SecureStore.getItemAsync(REFRESH_TOKEN_KEY).catch(() => null);

export const saveRefreshToken = (token: string): Promise<void> =>
  SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);

export const clearRefreshToken = (): Promise<void> =>
  SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => undefined);

/** 앱의 토큰은 이 기기 하나가 쓰므로 순서를 맞출 상대가 없다 */
export const withRefreshLock = <T>(send: () => Promise<T>): Promise<T> => send();
