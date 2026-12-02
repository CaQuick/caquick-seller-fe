import * as SecureStore from 'expo-secure-store';

import { mockSecureStore } from '@/test/mocks';

import * as native from './session-token';
import * as web from './session-token.web';

const fns = (mod: object) =>
  Object.entries(mod)
    .filter(([, v]) => typeof v === 'function')
    .map(([k]) => k)
    .sort();

describe('refresh 토큰 보관소', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  it('앱은 SecureStore caquick.refreshToken에 저장 → 읽기 → 삭제한다', async () => {
    expect(native.REFRESH_TOKEN_KEY).toBe('caquick.refreshToken');
    expect(await native.readRefreshToken()).toBeNull();
    await native.saveRefreshToken('r1');
    expect(mockSecureStore.get(native.REFRESH_TOKEN_KEY)).toBe('r1');
    expect(await native.readRefreshToken()).toBe('r1');
    await native.clearRefreshToken();
    expect(mockSecureStore.has(native.REFRESH_TOKEN_KEY)).toBe(false);
  });

  it('반증: 앱 키스토어가 던지면 읽기는 토큰 없음, 삭제는 조용히 끝난다', async () => {
    mockSecureStore.set(native.REFRESH_TOKEN_KEY, 'r1');
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('keystore'));
    jest.mocked(SecureStore.deleteItemAsync).mockRejectedValueOnce(new Error('keystore'));
    await expect(native.readRefreshToken()).resolves.toBeNull();
    await expect(native.clearRefreshToken()).resolves.toBeUndefined();
  });

  it('앱은 락 없이 바로 보낸다', async () => {
    const locks = { request: jest.fn() };
    jest.replaceProperty(globalThis, 'navigator', { locks } as unknown as Navigator);
    await expect(native.withRefreshLock(() => Promise.resolve('ok'))).resolves.toBe('ok');
    expect(locks.request).not.toHaveBeenCalled();
  });

  it('웹은 Web Locks의 같은 이름 락 안에서 보내고, Web Locks가 없으면 그대로 보낸다', async () => {
    const locks = {
      request: jest.fn((_name: string, cb: () => Promise<unknown>) => cb()),
    };
    jest.replaceProperty(globalThis, 'navigator', { locks } as unknown as Navigator);
    await expect(web.withRefreshLock(() => Promise.resolve('a'))).resolves.toBe('a');
    expect(locks.request).toHaveBeenCalledWith('caquick.refresh', expect.any(Function));

    jest.replaceProperty(globalThis, 'navigator', {} as Navigator);
    await expect(web.withRefreshLock(() => Promise.resolve('b'))).resolves.toBe('b');
    jest.replaceProperty(globalThis, 'navigator', undefined as unknown as Navigator);
    await expect(web.withRefreshLock(() => Promise.resolve('c'))).resolves.toBe('c');
    expect(locks.request).toHaveBeenCalledTimes(1);
  });

  it('웹은 저장하지 않고 읽으면 늘 null이다(쿠키는 JS가 볼 수 없다)', async () => {
    mockSecureStore.set(native.REFRESH_TOKEN_KEY, 'left');
    await web.saveRefreshToken('r1');
    expect(await web.readRefreshToken()).toBeNull();
    await web.clearRefreshToken();
    expect(mockSecureStore.get(native.REFRESH_TOKEN_KEY)).toBe('left');
    // 웹에서 SecureStore는 빈 모듈이라 부르면 예외다
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
  });

  it('반증: 두 구현은 같은 함수를 내놓는다 — 웹에서 빠진 함수는 undefined 호출로 깨진다', () => {
    expect(fns(web)).toEqual(fns(native));
    expect(fns(native)).toEqual([
      'clearRefreshToken',
      'readRefreshToken',
      'saveRefreshToken',
      'withRefreshLock',
    ]);
  });
});
