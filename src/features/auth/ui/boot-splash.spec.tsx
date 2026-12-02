import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { SplashScreen } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { HttpResponse, http } from 'msw';

import { resetSessionHooks } from '@/shared/api';
import { AUTH_URL } from '@/shared/config/env';
import { mockSecureStore } from '@/test/mocks';
import { gqlOk, restError, restOk } from '@/test/msw/graphql';
import { server } from '@/test/msw/server';
import { createTestQueryClient, renderWithProviders } from '@/test/render';

import { authKeys } from '../api/queryKeys';
import { AUTH_COPY } from '../model/messages';
import * as sessionModel from '../model/session';
import { useSessionStore } from '../model/session-store';
import { BootSplash } from './boot-splash';

jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  SplashScreen: { hideAsync: jest.fn(() => Promise.resolve()) },
}));

const me = {
  accountId: '7',
  username: 'hazecake',
  displayName: '김하제',
  storeId: '3',
  mustChangePassword: false,
  accountStatus: 'ACTIVE',
};
const session = {
  accessToken: 'at',
  tokenType: 'Bearer',
  expiresInSeconds: 900,
  accountStatus: 'ACTIVE',
  mustChangePassword: false,
  refreshToken: 'rt2',
  refreshExpiresAt: '2026-11-05T00:00:00.000Z',
};
const splash = () => screen.queryByLabelText('케이퀵 판매자 시작 중');

function open(queryClient: QueryClient = createTestQueryClient()) {
  return renderWithProviders(<BootSplash />, { queryClient });
}

describe('BootSplash', () => {
  beforeEach(() =>
    useSessionStore.setState({
      status: 'unknown',
      accessToken: null,
      expiresAt: null,
      mustChangePassword: false,
    }),
  );
  afterEach(() => {
    resetSessionHooks();
    jest.restoreAllMocks();
  });

  it('네이티브 스플래시를 내리고, 저장된 세션이 없으면 걷힌다', async () => {
    await open();
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
    await waitFor(() => expect(splash()).toBeNull());
    expect(useSessionStore.getState().status).toBe('anonymous');
  });

  it('세션을 복원하고 내 계정을 캐시에 채운 뒤 걷힌다', async () => {
    mockSecureStore.set('caquick.refreshToken', 'rt');
    server.use(restOk('/seller/refresh', session), gqlOk('SellerAuthMe', { sellerMe: me }));
    // 테스트 기본(gcTime 0)은 관찰자 없는 캐시를 바로 버린다. Infinity는 GC 타이머도 두지 않는다
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    await open(queryClient);
    await waitFor(() => expect(splash()).toBeNull());
    expect(queryClient.getQueryData(authKeys.me())).toEqual(me);
  });

  it('네트워크 장애면 토큰을 남기고 다시 시도를 띄운다', async () => {
    mockSecureStore.set('caquick.refreshToken', 'rt');
    server.use(http.post(`${AUTH_URL}/seller/refresh`, () => HttpResponse.error()));
    await open();
    expect(await screen.findByText(AUTH_COPY.offline)).toBeTruthy();
    expect(mockSecureStore.get('caquick.refreshToken')).toBe('rt');

    server.use(restOk('/seller/refresh', session), gqlOk('SellerAuthMe', { sellerMe: me }));
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(splash()).toBeNull());
    expect(useSessionStore.getState().status).toBe('authenticated');
  });

  it('세션 복원이 예상 밖 예외로 끝나도 스플래시에 멈추지 않고 다시 시도를 띄운다', async () => {
    jest.spyOn(sessionModel, 'bootstrap').mockRejectedValueOnce(new Error('unexpected'));
    await open();
    expect(await screen.findByText(AUTH_COPY.offline)).toBeTruthy();

    mockSecureStore.set('caquick.refreshToken', 'rt');
    server.use(restOk('/seller/refresh', session), gqlOk('SellerAuthMe', { sellerMe: me }));
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(splash()).toBeNull());
    expect(useSessionStore.getState().status).toBe('authenticated');
  });

  describe('저장소가 계속 던지면 로그인 화면으로 간다', () => {
    const read = jest.mocked(SecureStore.getItemAsync);
    const remove = jest.mocked(SecureStore.deleteItemAsync);
    const original = {
      read: read.getMockImplementation()!,
      remove: remove.getMockImplementation()!,
    };
    const broken = () => Promise.reject(new Error('keystore'));
    afterEach(() => {
      read.mockImplementation(original.read);
      remove.mockImplementation(original.remove);
    });

    /** anonymous면 세션 가드가 로그인 화면으로 보낸다 — 다시 시도에 머물면 안 된다 */
    async function expectLoginScreen() {
      await open();
      await waitFor(() => expect(splash()).toBeNull());
      expect(useSessionStore.getState().status).toBe('anonymous');
      expect(screen.queryByText(AUTH_COPY.offline)).toBeNull();
    }

    it('읽기가 던지면 토큰이 없는 것으로 본다', async () => {
      read.mockImplementation(broken);
      await expectLoginScreen();
    });

    it('남은 토큰을 서버가 거절하고 삭제가 던져도 세션을 끝낸다', async () => {
      mockSecureStore.set('caquick.refreshToken', 'stale');
      remove.mockImplementation(broken);
      server.use(restError('/seller/refresh', 401, 'x', 'INVALID_REFRESH_TOKEN'));
      await expectLoginScreen();
    });
  });

  describe('로딩 점', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('1초 안에는 보이지 않고 그 뒤에 나타난다', async () => {
      // 부팅이 끝나지 않게 저장소 읽기를 붙잡아 둔다
      jest.mocked(SecureStore.getItemAsync).mockReturnValueOnce(new Promise(() => undefined));
      await open();
      await act(() => jest.advanceTimersByTime(999));
      expect(screen.queryByTestId('boot-dots')).toBeNull();
      await act(() => jest.advanceTimersByTime(1));
      expect(screen.getByTestId('boot-dots')).toBeTruthy();
      expect(splash()).toBeTruthy();
    });
  });
});
