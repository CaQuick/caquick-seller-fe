import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { FakeNotification, installBrowser, uninstallBrowser, USER_AGENTS } from '@/test/browser';

import { HOME_COPY } from '../model/home';
import { NotificationBand } from './notification-band';

// jest는 네이티브로 해석한다 — 띠가 읽는 권한을 웹 구현으로
jest.mock('@/shared/lib/browser-notification', () =>
  jest.requireActual<object>('@/shared/lib/browser-notification.web'),
);

const band = () =>
  screen.queryByRole('button', {
    name: `${HOME_COPY.notificationBand}, ${HOME_COPY.notificationBandHint}`,
  });

describe('NotificationBand(웹)', () => {
  afterEach(() => uninstallBrowser());

  it.each<NotificationPermission>(['granted', 'denied'])(
    '누를 때만 권한을 묻고, %s로 결정되면 숨긴다',
    async (answer) => {
      installBrowser({ permission: 'default' });
      FakeNotification.answer = answer;
      await render(<NotificationBand />);
      // 자동으로 묻지 않는다
      expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
      await fireEvent.press(band()!);
      expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(band()).toBeNull());
    },
  );

  it('팝업을 그냥 닫아 미정으로 남으면 띠도 남는다', async () => {
    installBrowser({ permission: 'default' });
    FakeNotification.answer = 'default';
    await render(<NotificationBand />);
    await fireEvent.press(band()!);
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
    expect(band()).toBeTruthy();
  });

  it.each<[string, Parameters<typeof installBrowser>[0]]>([
    ['허용', { permission: 'granted' }],
    ['거부', { permission: 'denied' }],
    ['Notification API 없음', { notification: false }],
    ['모바일 브라우저(권한 미정)', { userAgent: USER_AGENTS.androidChrome, mobile: true }],
  ])('%s 상태에서는 띠를 그리지 않는다', async (_, browser) => {
    installBrowser(browser);
    await render(<NotificationBand />);
    expect(screen.queryByText(HOME_COPY.notificationBand)).toBeNull();
  });
});
