/** 웹 브라우저 알림(browser-notification.web.ts)의 네이티브 짝. 네이티브 알림은 OS 푸시가 맡아 전부 비어 있다 */
export type BrowserNotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export interface BrowserNotice {
  title: string;
  body: string;
  /** 같은 tag의 알림은 앞의 것을 대신하고 다시 울린다 */
  tag: string;
  onPress: () => void;
}

export const useBrowserNotificationPermission = (): BrowserNotificationPermission => 'unsupported';

export const requestBrowserNotificationPermission = (): Promise<void> => Promise.resolve();

export const showBrowserNotification = (_notice: BrowserNotice): boolean => false;
