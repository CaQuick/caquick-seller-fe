interface ConversationEvent {
  conversationId: string;
  lastMessageAt: string;
  unreadCount: number;
}

/**
 * 대화 목록 구독 이벤트에서 새 구매자 메시지를 고른다. 구독 인스턴스마다 하나.
 * 이벤트는 구매자 전송과 판매자 답장 때 오고, 답장은 판매자 읽음을 마지막 메시지까지 당겨 미읽음이 0이다.
 * 그래서 마지막 메시지가 본 것보다 새롭고 미읽음이 남았으면 구매자 메시지다.
 * 미읽음 수 증가로 보면 로컬 읽음(이벤트 없음) 뒤에 온 1건을 놓친다. 도착 순서가 보장되지 않아 본 시각 이하는 버린다
 */
export function createBuyerMessageFilter() {
  const seen = new Map<string, number>();
  return (event: ConversationEvent): boolean => {
    const at = Date.parse(event.lastMessageAt);
    if (at <= (seen.get(event.conversationId) ?? -Infinity)) return false;
    seen.set(event.conversationId, at);
    return event.unreadCount > 0;
  };
}
