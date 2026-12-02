import { router } from 'expo-router';

import { showBrowserNotification } from '@/shared/lib/browser-notification';
import { showToast } from '@/shared/ui';

const RECENT = 50;
const notified = new Set<string>();
const TITLE = '새 주문';

/**
 * 새 주문 인앱 토스트(누르면 주문 상세). 주문 구독과 포그라운드 푸시가 같은 주문을 알리므로
 * 최근 orderId를 기억해 먼저 온 쪽만 띄운다. 웹은 탭이 뒤에 있으면 브라우저 알림도 띄운다. 띄웠으면 true
 */
export function notifyNewOrder(orderId: string, summary: string): boolean {
  if (notified.has(orderId)) return false;
  notified.add(orderId);
  if (notified.size > RECENT) notified.delete(notified.values().next().value!);
  const open = () => router.push({ pathname: '/orders/[id]', params: { id: orderId } });
  showToast.info(summary ? `${TITLE}: ${summary}` : TITLE, open);
  showBrowserNotification({ title: TITLE, body: summary, tag: `order-${orderId}`, onPress: open });
  return true;
}
