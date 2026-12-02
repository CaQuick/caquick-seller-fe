import { useSyncExternalStore } from 'react';

import type { BrowserNotice, BrowserNotificationPermission } from './browser-notification';

// 모바일 브라우저는 서비스 워커 없이 알림을 띄우지 못한다(Android Chrome 생성자는 TypeError, iOS는 홈 화면 앱만)
const isMobile = () =>
  (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData?.mobile ===
    true || /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent);

/** 생성자가 던진 Notification. UA로 거르지 못한 브라우저도 한 번 막히면 미지원으로 읽는다 */
let blocked: unknown;

// iOS Safari 탭처럼 Notification API가 없는 브라우저도 있다
const read = (): BrowserNotificationPermission =>
  typeof Notification === 'undefined' || Notification === blocked || isMobile()
    ? 'unsupported'
    : Notification.permission;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

// 권한은 페이지 밖(주소창 사이트 설정)에서도 바뀐다 — 창으로 돌아올 때 다시 읽는다
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('focus', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('focus', listener);
  };
}

/** 홈 띠·설정 줄이 같은 값을 본다. 한쪽에서 허용하면 다른 쪽도 바로 바뀐다 */
export const useBrowserNotificationPermission = () => useSyncExternalStore(subscribe, read);

export async function requestBrowserNotificationPermission(): Promise<void> {
  if (read() === 'unsupported') return;
  await Notification.requestPermission();
  emit();
}

/**
 * 허용됐고 판매자가 이 페이지를 보고 있지 않을 때(다른 탭이거나 창에 포커스가 없음)만 시스템 알림을 띄운다.
 * 누르면 창으로 돌아와 onPress. 띄웠으면 true
 */
export function showBrowserNotification({ title, body, tag, onPress }: BrowserNotice): boolean {
  const away = document.visibilityState === 'hidden' || !document.hasFocus();
  if (read() !== 'granted' || !away) return false;
  // renotify(lib.dom에 없음): 같은 tag로 앞 알림을 바꿀 때도 다시 울린다. 빈 tag면 Chrome이 던진다
  const options: NotificationOptions & { renotify: boolean } = {
    body,
    tag,
    renotify: tag !== '',
  };
  let notification: Notification;
  try {
    notification = new Notification(title, options);
  } catch {
    blocked = Notification;
    emit();
    return false;
  }
  notification.onclick = () => {
    window.focus();
    notification.close();
    onPress();
  };
  return true;
}
