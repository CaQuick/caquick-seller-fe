import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { FakeNotification, installBrowser, uninstallBrowser, USER_AGENTS } from '@/test/browser';

import { SETTINGS_COPY as C } from '../model/copy';
import { PermissionRow } from './permission-row.web';

// jest는 네이티브로 해석한다 — 행이 읽는 권한을 웹 구현으로
jest.mock('@/shared/lib/browser-notification', () =>
  jest.requireActual<object>('@/shared/lib/browser-notification.web'),
);

describe('PermissionRow(웹)', () => {
  afterEach(() => uninstallBrowser());

  it('미정이면 눌러서 권한을 묻고, 허용되면 허용으로 바꾼다', async () => {
    installBrowser({ permission: 'default' });
    await render(<PermissionRow />);
    await fireEvent.press(
      screen.getByRole('button', {
        name: `${C.permission}, ${C.webPermissionDescription}, ${C.turnOn}`,
      }),
    );
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(C.granted)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('허용이면 상태만 보여 주고 누를 곳이 없다', async () => {
    installBrowser({ permission: 'granted' });
    await render(<PermissionRow />);
    expect(screen.getByText(C.granted)).toBeTruthy();
    expect(screen.getByText(C.webPermissionDescription)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('거부면 설정 열기 대신 브라우저 사이트 설정에서 허용하라고 안내한다', async () => {
    installBrowser({ permission: 'denied' });
    const openSettings = jest.spyOn(Linking, 'openSettings');
    await render(<PermissionRow />);
    expect(screen.getByText(C.denied)).toBeTruthy();
    expect(screen.getByText(C.webDenied)).toBeTruthy();
    expect(screen.queryByText(C.openSettings)).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(openSettings).not.toHaveBeenCalled();
    openSettings.mockRestore();
  });

  it.each<[string, Parameters<typeof installBrowser>[0]]>([
    ['Notification API가 없는 브라우저', { notification: false }],
    ['모바일 브라우저', { userAgent: USER_AGENTS.iphoneSafari }],
  ])('%s는 지원하지 않는다고 알린다', async (_, browser) => {
    installBrowser(browser);
    await render(<PermissionRow />);
    expect(screen.getByText('이 브라우저에서는 알림을 지원하지 않아요')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
