// refresh 토큰은 BE가 HttpOnly 쿠키로 들고 있어 JS가 읽거나 지울 수 없다 — 저장소 없이 쿠키에 맡긴다
export const readRefreshToken = (): Promise<string | null> => Promise.resolve(null);

export const saveRefreshToken = (_token: string): Promise<void> => Promise.resolve();

export const clearRefreshToken = (): Promise<void> => Promise.resolve();

const REFRESH_LOCK = 'caquick.refresh';

/**
 * 쿠키를 쓰는 요청을 탭 사이에서 하나씩 보낸다. 탭들이 쿠키 하나를 회전시켜, 겹치면 늦은 탭이 폐기된 쿠키로 401을 받는다.
 * 락을 기다린 탭은 앞 탭이 회전시킨 쿠키로 보낸다. Web Locks가 없는 브라우저는 그대로 보낸다
 */
export function withRefreshLock<T>(send: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Partial<Navigator> | undefined)?.locks;
  return locks ? locks.request(REFRESH_LOCK, send) : send();
}
