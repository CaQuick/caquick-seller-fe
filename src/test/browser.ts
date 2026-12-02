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

const events = new EventTarget();
const page = { visibilityState: 'visible' as DocumentVisibilityState };
export const focusSpy = jest.fn();

const GLOBALS = {
  document: page,
  Notification: FakeNotification,
  addEventListener: events.addEventListener.bind(events),
  removeEventListener: events.removeEventListener.bind(events),
  focus: focusSpy,
};

const saved = new Map<string, PropertyDescriptor | undefined>();

export function installBrowser({
  permission = 'default',
  hidden = false,
  notification = true,
}: { permission?: NotificationPermission; hidden?: boolean; notification?: boolean } = {}) {
  FakeNotification.permission = permission;
  FakeNotification.answer = 'granted';
  FakeNotification.shown.length = 0;
  FakeNotification.requestPermission.mockClear();
  focusSpy.mockClear();
  setHidden(hidden);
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

/** 사용자가 다른 창(브라우저 설정 등)에서 돌아온다 */
export const focusWindow = () => events.dispatchEvent(new Event('focus'));
