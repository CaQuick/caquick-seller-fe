import * as SecureStore from 'expo-secure-store';

/** 앱의 refresh 토큰 보관소. 웹은 BE가 HttpOnly 쿠키로 들고 있어 session-token.web.ts가 비어 있다 */
export const REFRESH_TOKEN_KEY = 'caquick.refreshToken';

export const readRefreshToken = (): Promise<string | null> =>
  SecureStore.getItemAsync(REFRESH_TOKEN_KEY);

export const saveRefreshToken = (token: string): Promise<void> =>
  SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);

export const clearRefreshToken = (): Promise<void> =>
  SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
