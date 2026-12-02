import * as Notifications from 'expo-notifications';
import { Slot, Stack } from 'expo-router';
import { act, renderRouter, waitFor } from 'expo-router/testing-library';
import { type Sink } from 'graphql-ws';
import { toast } from 'sonner-native';

import { useSessionStore } from '@/features/auth';
import { useNewOrderNotices } from '@/features/orders';
import {
  FakeNotification,
  focusSpy,
  installBrowser,
  setFocused,
  setHidden,
  uninstallBrowser,
} from '@/test/browser';
import { createTestQueryClient, Providers } from '@/test/render';

import { usePushNotifications } from './use-push-notifications.web';

// jest는 네이티브로 해석한다 — 웹 훅이 부르는 브라우저 알림도 웹 구현으로
jest.mock('@/shared/lib/browser-notification', () =>
  jest.requireActual<object>('@/shared/lib/browser-notification.web'),
);
jest.mock('sonner-native', () => ({ toast: Object.assign(jest.fn(), { dismiss: jest.fn() }) }));
const mockSubs: { query: string; sink: Sink }[] = [];
const mockUnsubscribe = jest.fn();
jest.mock('graphql-ws', () => ({
  createClient: jest.fn(() => ({
    subscribe: jest.fn(({ query }: { query: string }, sink: Sink) => {
      mockSubs.push({ query, sink });
      return mockUnsubscribe;
    }),
    on: jest.fn(),
    dispose: jest.fn(),
    terminate: jest.fn(),
  })),
}));

const queryClient = createTestQueryClient();
function Layout() {
  usePushNotifications(queryClient);
  return <Slot />;
}
const blank = () => null;
const routes = {
  _layout: Layout,
  index: blank,
  chats: blank,
  'chats/[conversationId]': blank,
  'orders/[id]': blank,
};
const open = (initialUrl = '/') => renderRouter(routes, { initialUrl });

/** 그 필드를 구독한 sink들 */
const sinks = (field: string) => mockSubs.filter((s) => s.query.includes(field)).map((s) => s.sink);
const publish = (field: string, payload: object) =>
  act(async () => {
    sinks(field).forEach((sink) => sink.next({ data: { [field]: payload } }));
    await Promise.resolve();
  });

const signedIn = { status: 'authenticated' as const, accessToken: 'at', mustChangePassword: false };
const setSession = (s: Partial<ReturnType<typeof useSessionStore.getState>>) =>
  act(() => Promise.resolve(useSessionStore.setState(s)));

let minute = 0;
/** 매번 더 새 마지막 메시지 시각으로 대화 갱신 이벤트를 보낸다 */
const emit = (
  patch: { conversationId?: string; unreadCount?: number; lastMessageAt?: string } = {},
) => {
  minute += 1;
  return publish('sellerConversationUpdated', {
    conversationId: 'c9',
    accountId: '1',
    buyerNickname: '김다은',
    lastMessagePreview: '안녕하세요',
    lastMessageAt: new Date(Date.UTC(2026, 11, 3, 1, minute)).toISOString(),
    sellerLastReadAt: null,
    unreadCount: 1,
    ...patch,
  });
};

const toasts = () => jest.mocked(toast).mock.calls.map(([text]) => text);

describe('usePushNotifications(웹)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSubs.length = 0;
    useSessionStore.setState(signedIn);
  });
  afterEach(() => uninstallBrowser());

  it('로그인 세션 동안만 대화를 구독하고, 세션이 끝나면 끊는다', async () => {
    installBrowser();
    useSessionStore.setState({ status: 'anonymous', accessToken: null });
    await open();
    expect(mockSubs).toHaveLength(0);
    await setSession({ ...signedIn, mustChangePassword: true });
    expect(mockSubs).toHaveLength(0);
    await setSession(signedIn);
    expect(sinks('sellerConversationUpdated')).toHaveLength(1);
    await setSession({ status: 'anonymous', accessToken: null });
    expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  });

  it('다른 화면의 새 문의는 푸시와 같은 문구로 토스트하고 대화·홈 캐시를 무효화한다', async () => {
    installBrowser({ permission: 'granted' });
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    await open('/orders/3');
    await emit();
    expect(toasts()).toEqual(['새 문의 · 안녕하세요']);
    expect(invalidate.mock.calls.map(([f]) => f?.queryKey)).toEqual([
      ['chats', 'conversations'],
      ['chats', 'messages', 'c9'],
      ['home'],
    ]);
    // 탭이 보이는 중이면 브라우저 알림은 띄우지 않는다
    expect(FakeNotification.shown).toHaveLength(0);
  });

  it('미리보기가 없으면 제목만 토스트한다', async () => {
    installBrowser();
    await open();
    await publish('sellerConversationUpdated', {
      conversationId: 'c9',
      accountId: '1',
      lastMessageAt: '2026-12-03T02:00:00.000Z',
      unreadCount: 1,
    });
    expect(toasts()).toEqual(['새 문의']);
  });

  it('탭이 뒤에 있고 허용됐으면 브라우저 알림도 띄우고, 누르면 창으로 돌아와 그 대화방을 연다', async () => {
    installBrowser({ permission: 'granted', hidden: true });
    const r = open();
    await r;
    await emit();
    expect(toasts()).toEqual(['새 문의 · 안녕하세요']);
    expect(FakeNotification.shown).toHaveLength(1);
    const [shown] = FakeNotification.shown;
    expect(shown).toMatchObject({
      title: '새 문의',
      options: { body: '안녕하세요', tag: 'chat-c9', renotify: true },
    });
    await act(() => Promise.resolve(shown!.onclick!()));
    expect(focusSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(r.getPathname()).toBe('/chats/c9'));
  });

  it.each<NotificationPermission>(['default', 'denied'])(
    '권한이 %s이면 탭이 뒤에 있어도 브라우저 알림 없이 토스트만 남긴다',
    async (permission) => {
      installBrowser({ permission, hidden: true });
      await open();
      await emit();
      expect(toasts()).toEqual(['새 문의 · 안녕하세요']);
      expect(FakeNotification.shown).toHaveLength(0);
    },
  );

  it('채팅 탭에서는 토스트를 탭 화면에 맡기고, 탭이 뒤에 있을 때만 브라우저 알림을 띄운다', async () => {
    installBrowser({ permission: 'granted' });
    await open('/chats');
    await emit();
    expect(FakeNotification.shown).toHaveLength(0);
    setHidden(true);
    await emit();
    expect(FakeNotification.shown).toHaveLength(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it('그 대화방을 보고 있으면 알리지 않고, 방에 둔 채 다른 탭·창으로 가면 브라우저 알림만 띄운다', async () => {
    installBrowser({ permission: 'granted' });
    await open('/chats/c9');
    await emit();
    expect(FakeNotification.shown).toHaveLength(0);
    setHidden(true);
    await emit();
    setHidden(false);
    setFocused(false);
    await emit();
    expect(toast).not.toHaveBeenCalled();
    expect(FakeNotification.shown.map((n) => n.options.tag)).toEqual(['chat-c9', 'chat-c9']);
    await emit({ conversationId: 'c1' });
    expect(toasts()).toEqual(['새 문의 · 안녕하세요']);
    expect(FakeNotification.shown.map((n) => n.options.tag)).toEqual([
      'chat-c9',
      'chat-c9',
      'chat-c1',
    ]);
  });

  it('보고 있던 대화방의 알림을 누르면 창으로만 돌아오고 같은 방을 또 쌓지 않는다', async () => {
    installBrowser({ permission: 'granted', hidden: true });
    function StackLayout() {
      usePushNotifications(queryClient);
      return <Stack />;
    }
    const r = renderRouter({ ...routes, _layout: StackLayout }, { initialUrl: '/chats/c9' });
    await r;
    await emit();
    await act(() => Promise.resolve(FakeNotification.shown[0]!.onclick!()));
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(r.getPathname()).toBe('/chats/c9');
    // 최상위는 __root 하나, 화면 Stack은 그 안이다
    expect(r.getRouterState()?.routes[0]?.state?.routes).toHaveLength(1);
  });

  it('판매자 답장과 이미 본 이벤트는 알리지 않는다', async () => {
    installBrowser({ permission: 'granted', hidden: true });
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    await open();
    await emit({ unreadCount: 0 });
    const at = '2026-12-03T03:00:00.000Z';
    await emit({ lastMessageAt: at });
    await emit({ lastMessageAt: at });
    await emit({ lastMessageAt: '2026-12-03T02:59:00.000Z' });
    expect(toasts()).toEqual(['새 문의 · 안녕하세요']);
    expect(FakeNotification.shown).toHaveLength(1);
    expect(invalidate).toHaveBeenCalledTimes(3);
  });

  // 반증: 웹은 Expo 푸시 토큰·리스너가 없다(루트 레이아웃 크래시를 내던 API 포함)
  it('Expo 푸시 등록·리스너를 부르지 않는다', async () => {
    installBrowser();
    useSessionStore.setState({ status: 'anonymous', accessToken: null });
    await open();
    await setSession(signedIn);
    await emit();
    for (const fn of [
      Notifications.setNotificationHandler,
      Notifications.addNotificationReceivedListener,
      Notifications.addNotificationResponseReceivedListener,
      Notifications.getLastNotificationResponse,
      Notifications.clearLastNotificationResponse,
      Notifications.getPermissionsAsync,
      Notifications.requestPermissionsAsync,
      Notifications.getExpoPushTokenAsync,
    ])
      expect(fn).not.toHaveBeenCalled();
  });
});

describe('새 주문 브라우저 알림(웹)', () => {
  function WithOrders() {
    usePushNotifications(queryClient);
    useNewOrderNotices(true);
    return <Slot />;
  }
  const openWithOrders = () =>
    renderRouter(
      { ...routes, _layout: WithOrders },
      {
        initialUrl: '/',
        wrapper: ({ children }) => <Providers queryClient={queryClient}>{children}</Providers>,
      },
    );
  const order = (orderId: string) =>
    publish('sellerOrderUpdated', {
      orderId,
      status: 'SUBMITTED',
      pickupAt: '2026-10-12T02:00:00.000Z',
      buyerName: '김다은',
      totalPrice: 38000,
      productName: '딸기 타르트',
      updatedAt: '2026-10-06T02:00:00.000Z',
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockSubs.length = 0;
    useSessionStore.setState(signedIn);
  });
  afterEach(() => uninstallBrowser());

  it('탭이 뒤에 있으면 토스트와 함께 한 번만 띄우고, 누르면 창으로 돌아와 주문 상세를 연다', async () => {
    installBrowser({ permission: 'granted', hidden: true });
    const r = openWithOrders();
    await r;
    await order('51');
    await order('51');
    expect(toasts()).toEqual(['새 주문: 딸기 타르트 · 픽업 10/12 11:00']);
    expect(FakeNotification.shown).toHaveLength(1);
    const [shown] = FakeNotification.shown;
    expect(shown).toMatchObject({
      title: '새 주문',
      options: { body: '딸기 타르트 · 픽업 10/12 11:00', tag: 'order-51' },
    });
    await act(() => Promise.resolve(shown!.onclick!()));
    expect(focusSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(r.getPathname()).toBe('/orders/51'));
  });

  it('탭이 보이는 중이면 토스트만 띄운다', async () => {
    installBrowser({ permission: 'granted' });
    await openWithOrders();
    await order('52');
    expect(toasts()).toEqual(['새 주문: 딸기 타르트 · 픽업 10/12 11:00']);
    expect(FakeNotification.shown).toHaveLength(0);
  });
});
