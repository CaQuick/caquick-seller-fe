import { type QueryClient } from '@tanstack/react-query';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useSessionStore } from '@/features/auth';
import { SellerChatsConversationUpdatedDocument } from '@/features/chats';
import { subscribe } from '@/shared/api';
import { showBrowserNotification } from '@/shared/lib/browser-notification';
import { showToast } from '@/shared/ui';

import { createBuyerMessageFilter } from './buyer-message';
import { PUSH_COPY } from './copy';
import {
  type PushTarget,
  hrefFor,
  isInConversation,
  shouldToastMessage,
  staleKeysFor,
} from './routing';

type Session = ReturnType<typeof useSessionStore.getState>;
const isReady = (s: Session) => s.status === 'authenticated' && !s.mustChangePassword;

/**
 * 웹은 Expo 푸시를 받지 못한다(BE 푸시 플랫폼에 웹이 없다). 로그인 세션 동안 대화 구독으로 새 문의를
 * 푸시 수신 때와 같게 알리고(캐시 무효화 + 토스트), 판매자가 페이지를 보고 있지 않으면 브라우저 알림도 띄운다.
 * 새 주문은 (app) 레이아웃의 주문 구독이 알린다
 */
export function usePushNotifications(queryClient: QueryClient) {
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);
  const ready = useSessionStore(isReady);

  useEffect(() => {
    if (!ready) return;
    const isBuyerMessage = createBuyerMessageFilter();
    return subscribe(SellerChatsConversationUpdatedDocument, undefined, {
      next: ({ sellerConversationUpdated: event }) => {
        if (!isBuyerMessage(event)) return;
        const { conversationId } = event;
        const target: PushTarget = { kind: 'BUYER_MESSAGE', conversationId };
        for (const queryKey of staleKeysFor(target))
          void queryClient.invalidateQueries({ queryKey });
        const body = event.lastMessagePreview ?? '';
        if (shouldToastMessage(conversationId, pathRef.current))
          showToast.info(PUSH_COPY.foreground(PUSH_COPY.buyerMessage, body));
        // 그 방에 있어도 페이지를 보고 있지 않으면 알린다 — 방이 곧바로 읽음 처리해 다른 신호가 남지 않는다
        showBrowserNotification({
          title: PUSH_COPY.buyerMessage,
          body,
          tag: `chat-${conversationId}`,
          // 이미 그 방이면 창만 돌아온다 — push는 같은 방을 하나 더 쌓는다
          onPress: () => {
            if (!isInConversation(conversationId, pathRef.current)) router.push(hrefFor(target));
          },
        });
      },
    });
  }, [ready, queryClient]);
}
