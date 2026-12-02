import { act, renderHook } from '@testing-library/react-native';

import {
  FakeNotification,
  focusSpy,
  focusWindow,
  installBrowser,
  uninstallBrowser,
} from '@/test/browser';

import * as native from './browser-notification';
import {
  requestBrowserNotificationPermission,
  showBrowserNotification,
  useBrowserNotificationPermission,
} from './browser-notification.web';

const notice = (onPress = jest.fn()) => ({
  title: '새 주문',
  body: '케이크',
  tag: 'order-0',
  onPress,
});

describe('브라우저 알림(웹)', () => {
  afterEach(() => uninstallBrowser());

  describe('권한', () => {
    it.each<NotificationPermission>(['default', 'granted', 'denied'])(
      '브라우저 권한 %s를 그대로 읽는다',
      async (permission) => {
        installBrowser({ permission });
        const { result } = await renderHook(() => useBrowserNotificationPermission());
        expect(result.current).toBe(permission);
      },
    );

    it('Notification API가 없는 브라우저는 unsupported로 읽고 요청하지 않는다', async () => {
      installBrowser({ notification: false });
      const { result } = await renderHook(() => useBrowserNotificationPermission());
      expect(result.current).toBe('unsupported');
      await requestBrowserNotificationPermission();
      expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
    });

    it('요청 결과를 이 값을 보는 모든 화면에 바로 알린다', async () => {
      installBrowser();
      FakeNotification.answer = 'denied';
      const band = await renderHook(() => useBrowserNotificationPermission());
      const row = await renderHook(() => useBrowserNotificationPermission());
      await act(() => requestBrowserNotificationPermission());
      expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
      expect(band.result.current).toBe('denied');
      expect(row.result.current).toBe('denied');
    });

    it('사이트 설정에서 바꾸고 창으로 돌아오면 다시 읽는다', async () => {
      installBrowser({ permission: 'denied' });
      const { result, unmount } = await renderHook(() => useBrowserNotificationPermission());
      FakeNotification.permission = 'granted';
      await act(() => {
        focusWindow();
      });
      expect(result.current).toBe('granted');
      await unmount();
    });
  });

  describe('알림 표시', () => {
    it('탭이 뒤에 있고 허용됐으면 띄우고, 누르면 창으로 돌아와 닫고 onPress를 부른다', () => {
      installBrowser({ permission: 'granted', hidden: true });
      const onPress = jest.fn();
      expect(showBrowserNotification(notice(onPress))).toBe(true);
      const [shown] = FakeNotification.shown;
      expect(shown).toMatchObject({
        title: '새 주문',
        options: { body: '케이크', tag: 'order-0' },
      });
      shown!.onclick!();
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(shown!.close).toHaveBeenCalledTimes(1);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it.each<[string, Parameters<typeof installBrowser>[0]]>([
      ['탭이 보이는 중', { permission: 'granted', hidden: false }],
      ['권한 미정', { permission: 'default', hidden: true }],
      ['권한 거부', { permission: 'denied', hidden: true }],
      ['Notification API 없음', { notification: false, hidden: true }],
    ])('%s이면 띄우지 않는다', (_, browser) => {
      installBrowser(browser);
      expect(showBrowserNotification(notice())).toBe(false);
      expect(FakeNotification.shown).toHaveLength(0);
    });

    it('생성자가 막힌 브라우저(Android Chrome)에서는 던지지 않고 띄우지 않는다', () => {
      installBrowser({ permission: 'granted', hidden: true });
      class Blocked {
        static permission = 'granted';
        constructor() {
          throw new TypeError('Illegal constructor');
        }
      }
      Object.defineProperty(globalThis, 'Notification', { value: Blocked, configurable: true });
      expect(showBrowserNotification(notice())).toBe(false);
    });
  });

  // 반증: 네이티브 알림은 OS 푸시가 맡는다 — 브라우저 전역이 있어도 닿지 않는다
  it('네이티브는 권한을 unsupported로 읽고 요청·표시를 하지 않는다', async () => {
    installBrowser({ permission: 'granted', hidden: true });
    const { result } = await renderHook(() => native.useBrowserNotificationPermission());
    expect(result.current).toBe('unsupported');
    await native.requestBrowserNotificationPermission();
    expect(native.showBrowserNotification(notice())).toBe(false);
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
    expect(FakeNotification.shown).toHaveLength(0);
  });
});
