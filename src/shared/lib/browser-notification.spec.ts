import { act, renderHook } from '@testing-library/react-native';

import {
  FakeNotification,
  focusSpy,
  focusWindow,
  installBrowser,
  uninstallBrowser,
  USER_AGENTS,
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

    // 모바일 브라우저는 생성자가 막혀(서비스 워커 전용) 권한을 받아도 알림이 뜨지 않는다
    it.each<[string, Parameters<typeof installBrowser>[0]]>([
      ['Android Chrome', { userAgent: USER_AGENTS.androidChrome, mobile: true }],
      ['Android 태블릿(UA에 Mobile 없음)', { userAgent: USER_AGENTS.androidTablet, mobile: false }],
      ['iPhone Safari', { userAgent: USER_AGENTS.iphoneSafari }],
      ['userAgentData만 모바일', { mobile: true }],
    ])('%s는 권한과 무관하게 unsupported로 읽고 요청·표시하지 않는다', async (_, browser) => {
      installBrowser({ permission: 'granted', hidden: true, ...browser });
      const { result } = await renderHook(() => useBrowserNotificationPermission());
      expect(result.current).toBe('unsupported');
      await requestBrowserNotificationPermission();
      expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
      expect(showBrowserNotification(notice())).toBe(false);
      expect(FakeNotification.shown).toHaveLength(0);
    });

    it.each<[string, Parameters<typeof installBrowser>[0]]>([
      ['데스크톱 Chrome', { mobile: false }],
      ['데스크톱 Safari', { userAgent: USER_AGENTS.desktopSafari }],
      ['Windows Firefox', { userAgent: USER_AGENTS.windowsFirefox }],
    ])('%s는 브라우저 권한을 그대로 읽는다', async (_, browser) => {
      installBrowser({ permission: 'denied', ...browser });
      const { result } = await renderHook(() => useBrowserNotificationPermission());
      expect(result.current).toBe('denied');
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
        options: { body: '케이크', tag: 'order-0', renotify: true },
      });
      shown!.onclick!();
      expect(focusSpy).toHaveBeenCalledTimes(1);
      expect(shown!.close).toHaveBeenCalledTimes(1);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it.each<[string, boolean, boolean, boolean]>([
      ['탭이 보이고 창에 포커스가 있으면 띄우지 않는다', false, true, false],
      ['탭이 보여도 다른 창에 포커스가 있으면 띄운다', false, false, true],
      ['다른 탭을 보고 있으면 띄운다', true, false, true],
      ['숨겨진 탭이 포커스를 가진 것으로 읽혀도 띄운다', true, true, true],
    ])('%s', (_, hidden, focused, shown) => {
      installBrowser({ permission: 'granted', hidden, focused });
      expect(showBrowserNotification(notice())).toBe(shown);
      expect(FakeNotification.shown).toHaveLength(shown ? 1 : 0);
    });

    // 빈 tag에 renotify를 붙이면 Chrome 생성자가 TypeError를 던진다
    it('tag가 비면 renotify를 켜지 않는다', () => {
      installBrowser({ permission: 'granted', hidden: true });
      expect(showBrowserNotification({ ...notice(), tag: '' })).toBe(true);
      expect(FakeNotification.shown[0]!.options).toMatchObject({ renotify: false });
    });

    it.each<[string, Parameters<typeof installBrowser>[0]]>([
      ['권한 미정', { permission: 'default', hidden: true }],
      ['권한 거부', { permission: 'denied', hidden: true }],
      ['Notification API 없음', { notification: false, hidden: true }],
    ])('%s이면 띄우지 않는다', (_, browser) => {
      installBrowser(browser);
      expect(showBrowserNotification(notice())).toBe(false);
      expect(FakeNotification.shown).toHaveLength(0);
    });

    it('UA로 거르지 못한 브라우저도 생성자가 막히면 던지지 않고, 그 뒤로는 unsupported로 읽는다', async () => {
      installBrowser({ hidden: true, userAgent: USER_AGENTS.androidDesktopMode, mobile: false });
      class Blocked {
        static permission = 'granted';
        static readonly requestPermission = jest.fn();
        constructor() {
          throw new TypeError('Illegal constructor');
        }
      }
      Object.defineProperty(globalThis, 'Notification', { value: Blocked, configurable: true });
      const { result } = await renderHook(() => useBrowserNotificationPermission());
      expect(result.current).toBe('granted');
      await act(() => {
        expect(showBrowserNotification(notice())).toBe(false);
      });
      expect(result.current).toBe('unsupported');
      expect(showBrowserNotification(notice())).toBe(false);
      await requestBrowserNotificationPermission();
      expect(Blocked.requestPermission).not.toHaveBeenCalled();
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
