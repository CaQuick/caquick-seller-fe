import { useSyncExternalStore } from 'react';

import type { BrowserNotice, BrowserNotificationPermission } from './browser-notification';

// iOS Safari 탭처럼 Notification API가 없는 브라우저가 있다
const read = (): BrowserNotificationPermission =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

const listeners = new Set<() => void>();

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
  listeners.forEach((listener) => listener());
}

/** 탭이 뒤에 있고 허용됐을 때만 시스템 알림을 띄운다. 누르면 창으로 돌아와 onPress. 띄웠으면 true */
export function showBrowserNotification({ title, body, tag, onPress }: BrowserNotice): boolean {
  if (read() !== 'granted' || document.visibilityState !== 'hidden') return false;
  let notification: Notification;
  try {
    notification = new Notification(title, { body, tag });
  } catch {
    // Android Chrome은 서비스 워커 없는 생성자를 막는다
    return false;
  }
  notification.onclick = () => {
    window.focus();
    notification.close();
    onPress();
  };
  return true;
}
