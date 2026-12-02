// refresh 토큰은 BE가 HttpOnly 쿠키로 들고 있어 JS가 읽거나 지울 수 없다 — 저장소 없이 쿠키에 맡긴다
export const readRefreshToken = (): Promise<string | null> => Promise.resolve(null);

export const saveRefreshToken = (_token: string): Promise<void> => Promise.resolve();

export const clearRefreshToken = (): Promise<void> => Promise.resolve();
