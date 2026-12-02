import { createBuyerMessageFilter } from './buyer-message';

const at = (minute: number) => `2026-12-03T01:${String(minute).padStart(2, '0')}:00.000Z`;
const event = (minute: number, unreadCount: number, conversationId = 'c9') => ({
  conversationId,
  lastMessageAt: at(minute),
  unreadCount,
});

describe('createBuyerMessageFilter', () => {
  it('처음 보는 대화에 미읽음이 있으면 새 구매자 메시지다', () => {
    expect(createBuyerMessageFilter()(event(1, 1))).toBe(true);
  });

  it('판매자 답장(미읽음 0)은 알리지 않는다', () => {
    const isNew = createBuyerMessageFilter();
    expect(isNew(event(1, 1))).toBe(true);
    expect(isNew(event(2, 0))).toBe(false);
  });

  it('로컬에서 읽은 뒤 다시 온 1건도 새 메시지다', () => {
    // 반증: 미읽음 증가(1 → 1)로 판별했다면 놓친다
    const isNew = createBuyerMessageFilter();
    expect(isNew(event(1, 1))).toBe(true);
    expect(isNew(event(5, 1))).toBe(true);
  });

  it('같은 시각이나 더 오래된 이벤트(순서 뒤바뀜·중복)는 버린다', () => {
    const isNew = createBuyerMessageFilter();
    expect(isNew(event(3, 2))).toBe(true);
    expect(isNew(event(3, 2))).toBe(false);
    expect(isNew(event(2, 1))).toBe(false);
  });

  it('대화마다 따로 본다', () => {
    const isNew = createBuyerMessageFilter();
    expect(isNew(event(3, 1, 'c1'))).toBe(true);
    expect(isNew(event(2, 1, 'c2'))).toBe(true);
  });

  it('구독 인스턴스끼리 기억을 나누지 않는다', () => {
    createBuyerMessageFilter()(event(1, 1));
    expect(createBuyerMessageFilter()(event(1, 1))).toBe(true);
  });
});
