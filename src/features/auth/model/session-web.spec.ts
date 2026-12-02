import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { HttpResponse, delay, http } from 'msw';
import { Platform } from 'react-native';
import { toast } from 'sonner-native';

import { ApiError, getSessionHooks, gqlRequest, resetSessionHooks } from '@/shared/api';
import { PingDocument } from '@/shared/api/ping';
import { AUTH_URL, GRAPHQL_URL } from '@/shared/config/env';
import { captureRest, gqlError, restError } from '@/test/msw/graphql';
import { server } from '@/test/msw/server';

import { AUTH_COPY } from './messages';
import { bootstrap, changePassword, installSessionHooks, login, logout } from './session';
import { useSessionStore } from './session-store';

// jest는 네이티브로 해석한다 — 웹 번들처럼 토큰 보관소를 웹 구현으로 바꾼다
jest.mock('./session-token', () => jest.requireActual<object>('./session-token.web'));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('sonner-native', () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

/** 쿠키 모드 응답 — refresh 토큰은 Set-Cookie로만 오고 바디에는 없다 */
const cookieSession = (mustChangePassword = false, accessToken = 'at') =>
  HttpResponse.json({
    accessToken,
    tokenType: 'Bearer',
    expiresInSeconds: 900,
    accountStatus: 'ACTIVE',
    mustChangePassword,
  });

/** X-Client 없이 쿠키만 싣고 바디 토큰은 없다 */
const cookieOnly = { xClient: null, credentials: 'include', authorization: null, body: undefined };

const signedIn = (mustChangePassword = false) =>
  useSessionStore.getState().setSession({ accessToken: 'at', mustChangePassword });

/** 웹에서 SecureStore는 빈 모듈이라 한 번이라도 부르면 예외로 세션 흐름이 멈춘다 */
function expectNoSecureStore() {
  expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  expect(SecureStore.deleteItemAsync).not.toHaveBeenCalled();
}

describe('웹 세션(쿠키)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.replaceProperty(Platform, 'OS', 'web');
    useSessionStore.setState({
      status: 'unknown',
      accessToken: null,
      expiresAt: null,
      mustChangePassword: false,
    });
    installSessionHooks();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    resetSessionHooks();
  });

  describe('bootstrap', () => {
    const loadMe = jest.fn(() => Promise.resolve());
    beforeEach(() => loadMe.mockReset().mockResolvedValue(undefined));

    it('저장된 토큰이 없어도 쿠키로 refresh를 한 번 시도해 세션을 복원한다', async () => {
      const refresh = captureRest('/seller/refresh', () => cookieSession());
      server.use(refresh.handler);
      expect(await bootstrap(loadMe)).toBe('ready');
      expect(refresh.sent).toEqual([cookieOnly]);
      expect(useSessionStore.getState()).toMatchObject({
        status: 'authenticated',
        accessToken: 'at',
      });
      expect(loadMe).toHaveBeenCalledTimes(1);
      expectNoSecureStore();
    });

    it.each([
      ['쿠키 없음', 'MISSING_REFRESH_TOKEN'],
      ['폐기·만료된 쿠키', 'INVALID_REFRESH_TOKEN'],
    ])('%s(401)이면 안내 없이 로그인 화면 상태(anonymous)로 끝난다', async (_, code) => {
      server.use(restError('/seller/refresh', 401, 'x', code));
      expect(await bootstrap(loadMe)).toBe('ready');
      expect(useSessionStore.getState().status).toBe('anonymous');
      expect(loadMe).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
      expectNoSecureStore();
    });

    it('변경이 강제된 세션은 계정 조회 없이 끝난다(변경 화면으로 간다)', async () => {
      server.use(captureRest('/seller/refresh', () => cookieSession(true)).handler);
      expect(await bootstrap(loadMe)).toBe('ready');
      expect(useSessionStore.getState()).toMatchObject({
        status: 'authenticated',
        mustChangePassword: true,
      });
      expect(loadMe).not.toHaveBeenCalled();
    });

    it('네트워크 장애면 offline이고, 다시 부르면 쿠키로 이어서 복원한다', async () => {
      server.use(http.post(`${AUTH_URL}/seller/refresh`, () => HttpResponse.error()));
      expect(await bootstrap(loadMe)).toBe('offline');
      expect(useSessionStore.getState().status).toBe('unknown');

      server.use(captureRest('/seller/refresh', () => cookieSession()).handler);
      expect(await bootstrap(loadMe)).toBe('ready');
      expect(useSessionStore.getState().status).toBe('authenticated');
    });
  });

  it('로그인은 쿠키로 refresh 토큰을 받고 메모리 세션만 연다', async () => {
    const req = captureRest('/seller/login', () => cookieSession());
    server.use(req.handler);
    await login('seller01', 'Password1!');
    expect(req.sent).toEqual([
      { ...cookieOnly, body: { username: 'seller01', password: 'Password1!' } },
    ]);
    expect(useSessionStore.getState().status).toBe('authenticated');
    expectNoSecureStore();
  });

  describe('비밀번호 강제 변경', () => {
    it('로그인 → 403 PASSWORD_CHANGE_REQUIRED면 변경 화면 → 변경하면 세션을 비운다', async () => {
      server.use(captureRest('/seller/login', () => cookieSession(true)).handler);
      await login('seller01', 'Initial1!');

      server.use(
        gqlError('Ping', {
          message: '변경 필요',
          code: 'PASSWORD_CHANGE_REQUIRED',
          classification: 'FORBIDDEN',
          statusCode: 403,
        }),
      );
      await expect(gqlRequest(PingDocument)).rejects.toMatchObject({
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
      expect(router.replace).toHaveBeenCalledWith('/change-password');
      expect(useSessionStore.getState()).toMatchObject({
        status: 'authenticated',
        mustChangePassword: true,
      });

      const change = captureRest('/seller/change-password', () => HttpResponse.json({ ok: true }));
      server.use(change.handler);
      await changePassword('Initial1!', 'Next1234!');
      expect(change.sent).toEqual([
        {
          ...cookieOnly,
          authorization: 'Bearer at',
          body: { currentPassword: 'Initial1!', newPassword: 'Next1234!' },
        },
      ]);
      expect(useSessionStore.getState().status).toBe('anonymous');
      expectNoSecureStore();
    });

    it('변경 중 액세스 토큰이 만료되면 쿠키로 갱신해 새 토큰으로 다시 보낸다', async () => {
      signedIn(true);
      const refresh = captureRest('/seller/refresh', () => cookieSession(true, 'at2'));
      const auths: (string | null)[] = [];
      server.use(
        refresh.handler,
        http.post(`${AUTH_URL}/seller/change-password`, ({ request }) => {
          auths.push(request.headers.get('authorization'));
          return auths.length === 1
            ? HttpResponse.json(
                { message: '만료', code: 401, data: null, errorCode: 'INVALID_ACCESS_TOKEN' },
                { status: 401 },
              )
            : HttpResponse.json({ ok: true });
        }),
      );
      await changePassword('Initial1!', 'Next1234!');
      expect(refresh.sent).toEqual([cookieOnly]);
      expect(auths).toEqual(['Bearer at', 'Bearer at2']);
      expect(useSessionStore.getState().status).toBe('anonymous');
    });
  });

  describe('logout', () => {
    it('저장된 토큰이 없어도 쿠키로 서버 세션을 폐기하고 로컬을 비운다', async () => {
      signedIn();
      const out = captureRest('/seller/logout');
      server.use(out.handler);
      await logout();
      expect(out.sent).toEqual([cookieOnly]);
      expect(useSessionStore.getState().status).toBe('anonymous');
      expectNoSecureStore();
    });

    it('쿠키가 이미 없어 서버가 401이어도 로컬은 비운다', async () => {
      signedIn();
      server.use(restError('/seller/logout', 401, 'x', 'MISSING_REFRESH_TOKEN'));
      await expect(logout()).resolves.toBeUndefined();
      expect(useSessionStore.getState().status).toBe('anonymous');
    });

    it.each([
      ['네트워크 장애', http.post(`${AUTH_URL}/seller/logout`, () => HttpResponse.error())],
      ['서버 5xx', restError('/seller/logout', 503, 'down')],
    ])(
      '반증: %s로 쿠키 세션을 끝내지 못하면 세션을 남기고 던진다 — 다시 누르면 끝낸다',
      async (_, handler) => {
        signedIn();
        server.use(handler);
        await expect(logout()).rejects.toBeInstanceOf(ApiError);
        // 로컬만 비우면 남은 쿠키로 새로고침 때 다시 로그인된다
        expect(useSessionStore.getState()).toMatchObject({
          status: 'authenticated',
          accessToken: 'at',
        });

        server.use(captureRest('/seller/logout').handler);
        await logout();
        expect(useSessionStore.getState().status).toBe('anonymous');
      },
    );
  });

  describe('다른 탭의 계정 전환', () => {
    /** BE 액세스 토큰처럼 `sub`에 계정 id를 담은 JWT 모양 */
    const jwt = (sub: string, nonce: string) =>
      `h.${Buffer.from(JSON.stringify({ sub, typ: 'seller' })).toString('base64url')}.${nonce}`;
    const signedInAs = (sub: string) =>
      useSessionStore
        .getState()
        .setSession({ accessToken: jwt(sub, 'a'), mustChangePassword: false });

    it('다른 탭이 다른 계정으로 로그인해 쿠키가 바뀌었으면 새 토큰을 받지 않고 이 탭 세션을 끝낸다', async () => {
      signedInAs('7');
      server.use(captureRest('/seller/refresh', () => cookieSession(false, jwt('8', 'b'))).handler);
      await expect(getSessionHooks().refresh()).resolves.toBe(false);
      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', accessToken: null });
      expect(toast.error).toHaveBeenCalledWith(AUTH_COPY.accountSwitched);
    });

    it('반증: 요청이 401로 갱신하다 계정이 바뀐 걸 알면 새 계정 토큰으로 다시 보내지 않는다', async () => {
      signedInAs('7');
      const auths: (string | null)[] = [];
      server.use(
        captureRest('/seller/refresh', () => cookieSession(false, jwt('8', 'b'))).handler,
        http.post(GRAPHQL_URL, ({ request }) => {
          auths.push(request.headers.get('authorization'));
          return HttpResponse.json({ message: '만료' }, { status: 401 });
        }),
      );
      await expect(gqlRequest(PingDocument)).rejects.toMatchObject({
        classification: 'UNAUTHENTICATED',
      });
      expect(auths).toEqual([`Bearer ${jwt('7', 'a')}`]);
    });

    it('반증: 전환으로 끝난 뒤 늦게 온 401은 쿠키로 세션을 다시 열지 않는다', async () => {
      signedInAs('7');
      const refresh = captureRest('/seller/refresh', () => cookieSession(false, jwt('8', 'b')));
      server.use(
        refresh.handler,
        http.post(GRAPHQL_URL, () => HttpResponse.json({ message: '만료' }, { status: 401 })),
      );
      await expect(getSessionHooks().refresh()).resolves.toBe(false);
      await expect(gqlRequest(PingDocument)).rejects.toMatchObject({
        classification: 'UNAUTHENTICATED',
      });
      expect(refresh.sent).toHaveLength(1);
      expect(useSessionStore.getState()).toMatchObject({ status: 'anonymous', accessToken: null });
    });

    it.each([
      ['JSON이 아닌 본문', 'h.@@@.s'],
      ['sub가 없는 본문', `h.${Buffer.from('{}').toString('base64url')}.s`],
    ])('지금 토큰의 계정을 읽지 못하면(%s) 전환으로 보지 않는다', async (_, accessToken) => {
      useSessionStore.getState().setSession({ accessToken, mustChangePassword: false });
      server.use(captureRest('/seller/refresh', () => cookieSession(false, jwt('8', 'b'))).handler);
      await expect(getSessionHooks().refresh()).resolves.toBe(true);
      expect(useSessionStore.getState().accessToken).toBe(jwt('8', 'b'));
    });

    it('같은 계정으로 다시 로그인했으면 새 토큰으로 이어 쓴다', async () => {
      signedInAs('7');
      server.use(captureRest('/seller/refresh', () => cookieSession(false, jwt('7', 'b'))).handler);
      await expect(getSessionHooks().refresh()).resolves.toBe(true);
      expect(useSessionStore.getState()).toMatchObject({
        status: 'authenticated',
        accessToken: jwt('7', 'b'),
      });
      expect(toast.error).not.toHaveBeenCalled();
    });
  });

  /**
   * 탭마다 refresh가 따로 돌고 브라우저 쿠키는 하나다. 탭 안의 refreshOnce 묶기를 건너뛰려고 refresh 훅을 직접 겹쳐 부른다.
   * BE는 refresh마다 쿠키를 회전시키고 옛 쿠키는 401로 거절한다(재사용 탐지는 없어 다른 세션은 건드리지 않는다).
   */
  describe('여러 탭', () => {
    let tail: Promise<unknown>;
    const locks = {
      request: jest.fn((_name: string, granted: () => Promise<unknown>) => {
        const run = tail.then(granted);
        tail = run.catch(() => undefined);
        return run;
      }),
    };

    function cookieBackend() {
      const be = { jar: 'c0', live: 'c0' as string | null, sent: [] as string[] };
      // 보낼 때의 쿠키가 실리고, 응답 전에 다른 탭 요청이 끼어들 틈을 둔다
      const handle = (end: () => Response) => async () => {
        const cookie = be.jar;
        be.sent.push(cookie);
        await delay(20);
        if (cookie !== be.live)
          return HttpResponse.json(
            { message: 'x', code: 401, data: null, errorCode: 'INVALID_REFRESH_TOKEN' },
            { status: 401 },
          );
        return end();
      };
      server.use(
        http.post(
          `${AUTH_URL}/seller/refresh`,
          handle(() => {
            be.live = be.jar = `c${be.sent.length}`;
            return cookieSession();
          }),
        ),
        http.post(
          `${AUTH_URL}/seller/logout`,
          handle(() => {
            be.live = null;
            be.jar = '';
            return new HttpResponse(null, { status: 204 });
          }),
        ),
      );
      return be;
    }

    beforeEach(() => {
      tail = Promise.resolve();
      jest.replaceProperty(globalThis, 'navigator', { locks } as unknown as Navigator);
      signedIn();
    });

    it('반증: 동시에 refresh해도 락을 기다린 탭이 회전된 쿠키로 보내 둘 다 세션을 유지한다', async () => {
      const be = cookieBackend();
      const { refresh } = getSessionHooks();
      await expect(Promise.all([refresh(), refresh()])).resolves.toEqual([true, true]);
      expect(be.sent).toEqual(['c0', 'c1']);
      expect(useSessionStore.getState().status).toBe('authenticated');
      expect(locks.request).toHaveBeenCalledTimes(2);
    });

    it('반증: 다른 탭의 refresh와 겹친 로그아웃도 회전된 쿠키로 보내 서버 세션을 끝낸다', async () => {
      const be = cookieBackend();
      await Promise.all([getSessionHooks().refresh(), logout()]);
      expect(be.sent).toEqual(['c0', 'c1']);
      expect(be.live).toBeNull();
      expect(useSessionStore.getState().status).toBe('anonymous');
    });
  });
});
