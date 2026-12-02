import { renderRouter, screen, within } from 'expo-router/testing-library';
import { delay, http } from 'msw';
import { Text } from 'react-native';

import { useSessionStore } from '@/features/auth';
import { resetSessionHooks } from '@/shared/api';
import { AUTH_URL } from '@/shared/config/env';
import { mockSecureStore } from '@/test/mocks';
import { server } from '@/test/msw/server';

import R_layout from '../../app/_layout';

// jest는 네이티브로 해석한다 — 웹 루트 트리를 보려고 폰 폭 열만 웹 구현으로 바꾼다
jest.mock('@/shared/ui/phone-column', () =>
  jest.requireActual<object>('@/shared/ui/phone-column.web'),
);

describe('웹 루트 레이아웃', () => {
  afterEach(() => resetSessionHooks());

  it('화면과 부팅 스플래시가 모두 폰 폭 열 안에 있고 열 밖에는 아무것도 그리지 않는다', async () => {
    useSessionStore.setState({ status: 'unknown', accessToken: null, mustChangePassword: false });
    // 부팅이 끝나지 않게 refresh를 붙잡아 스플래시를 띄워 둔다
    mockSecureStore.set('caquick.refreshToken', 'rt');
    server.use(http.post(`${AUTH_URL}/seller/refresh`, () => delay('infinite')));

    await renderRouter(
      { _layout: R_layout, index: () => <Text>홈 화면</Text> },
      { initialUrl: '/' },
    );

    const column = screen.getByTestId('phone-column');
    expect(within(column).getByText('홈 화면')).toBeTruthy();
    expect(within(column).getByLabelText('케이퀵 판매자 시작 중')).toBeTruthy();
    // 바깥 배경 View는 GestureHandlerRootView의 유일한 자식이다
    expect(column.parent?.parent?.children).toEqual([column.parent]);
  });
});
