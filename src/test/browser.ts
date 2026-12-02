import { cleanup } from '@testing-library/react-native';

/**
 * jest(react-native-env)에는 DOM이 없다 — 브라우저 알림 코드가 쓰는 만큼만 흉내 낸다.
 * window는 globalThis이므로 전역에 붙이고, spec의 afterEach에서 uninstallBrowser로 지운다
 */
export class FakeNotification {
  static permission: NotificationPermission = 'default';
  /** 권한 팝업에서 사용자가 고를 답 */
  static answer: NotificationPermission = 'granted';
  static readonly requestPermission = jest.fn(() => {
    FakeNotification.permission = FakeNotification.answer;
    return Promise.resolve(FakeNotification.answer);
  });
  static readonly shown: FakeNotification[] = [];
  onclick: (() => void) | null = null;
  readonly close = jest.fn();
  readonly title: string;
  readonly options: NotificationOptions;
  constructor(title: string, options: NotificationOptions) {
    this.title = title;
    this.options = options;
    FakeNotification.shown.push(this);
  }
}

/** 실제 브라우저 UA(Chrome은 UA 축소 형식) */
export const USER_AGENTS = {
  desktopChrome:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  desktopSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  windowsFirefox:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  /** Android Chrome의 '데스크톱 사이트' — UA로는 모바일인지 모른다 */
  androidDesktopMode:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const events = new EventTarget();
const page = {
  visibilityState: 'visible' as DocumentVisibilityState,
  focused: true,
  hasFocus: () => page.focused,
};
const agent: { userAgent: string; userAgentData?: { mobile: boolean } } = {
  userAgent: USER_AGENTS.desktopChrome,
};
export const focusSpy = jest.fn();

const GLOBALS = {
  document: page,
  navigator: agent,
  Notification: FakeNotification,
  addEventListener: events.addEventListener.bind(events),
  removeEventListener: events.removeEventListener.bind(events),
  focus: focusSpy,
};

const saved = new Map<string, PropertyDescriptor | undefined>();

/** focused는 창 포커스(document.hasFocus), mobile은 navigator.userAgentData.mobile(없는 브라우저는 생략) */
export function installBrowser({
  permission = 'default',
  hidden = false,
  focused = !hidden,
  notification = true,
  userAgent = USER_AGENTS.desktopChrome,
  mobile,
}: {
  permission?: NotificationPermission;
  hidden?: boolean;
  focused?: boolean;
  notification?: boolean;
  userAgent?: string;
  mobile?: boolean;
} = {}) {
  FakeNotification.permission = permission;
  FakeNotification.answer = 'granted';
  FakeNotification.shown.length = 0;
  FakeNotification.requestPermission.mockClear();
  focusSpy.mockClear();
  setHidden(hidden);
  setFocused(focused);
  agent.userAgent = userAgent;
  agent.userAgentData = mobile === undefined ? undefined : { mobile };
  for (const [key, value] of Object.entries(GLOBALS)) {
    if (key === 'Notification' && !notification) continue;
    if (!saved.has(key)) saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
}

/** 렌더한 트리를 먼저 내려(구독 해제가 removeEventListener를 부른다) 설치 전 전역으로 되돌린다 */
export async function uninstallBrowser() {
  await cleanup();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  saved.clear();
}

export function setHidden(hidden: boolean) {
  page.visibilityState = hidden ? 'hidden' : 'visible';
}

export function setFocused(focused: boolean) {
  page.focused = focused;
}

/** 사용자가 다른 창(브라우저 설정 등)에서 돌아온다 */
export const focusWindow = () => events.dispatchEvent(new Event('focus'));
