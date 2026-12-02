/**
 * 채팅방은 최신이 아래인 inverted 목록이다. 웹에서는 scaleY(-1)로 뒤집혀 브라우저 기본 휠이 거꾸로 도는데,
 * react-native-web의 VirtualizedList가 휠을 가로채 방향을 되돌린다(necolas/react-native-web#995 패치).
 * 앱은 따로 뒤집지 않으므로(두 번 뒤집힌다) 이 보정이 업그레이드로 빠지면 여기서 걸리게 한다.
 */

interface WheelEvent {
  target: { scrollTop: number; scrollHeight: number; clientHeight: number };
  deltaY: number;
  preventDefault: () => void;
}
interface WebList {
  _scrollRef: { getScrollableNode: () => { scrollTop: number } } | null;
  _totalCellLength: number;
  invertedWheelEventHandler: (e: WheelEvent) => void;
  setupWebWheelHandler: () => void;
}
interface WebListClass {
  new (props: object): WebList;
  prototype: WebList;
}

const VirtualizedList = jest.requireActual<WebListClass>(
  'react-native-web/dist/cjs/vendor/react-native/VirtualizedList',
);

/** 스크롤 위치 200에서 말풍선(스크롤 없는 자식) 위로 휠을 굴린 뒤의 목록 위치 */
function wheel(inverted: boolean, deltaY: number) {
  const list = new VirtualizedList({
    data: [],
    getItemCount: () => 0,
    getItem: () => null,
    renderItem: () => null,
    inverted,
  });
  const node = { scrollTop: 200 };
  list._scrollRef = { getScrollableNode: () => node };
  list._totalCellLength = 2000;
  const preventDefault = jest.fn();
  list.invertedWheelEventHandler({
    target: { scrollTop: 0, scrollHeight: 40, clientHeight: 40 },
    deltaY,
    preventDefault,
  });
  return { scrollTop: node.scrollTop, prevented: preventDefault.mock.calls.length > 0 };
}

describe('웹 채팅방 휠 방향(react-native-web inverted 보정)', () => {
  it('마운트 때 스크롤 노드에 휠 핸들러를 다는 경로가 있다', () => {
    expect(VirtualizedList.prototype.setupWebWheelHandler).toEqual(expect.any(Function));
  });

  it.each([
    [-120, 320],
    [80, 120],
  ])('inverted 목록은 휠 %i을 뒤집어 적용한다(스크롤 위치 %i)', (deltaY, scrollTop) => {
    // 위로 굴리면(음수) 오래된 메시지 쪽, 즉 뒤집힌 목록의 scrollTop이 커지는 쪽으로 간다
    expect(wheel(true, deltaY)).toEqual({ scrollTop, prevented: true });
  });

  // 반증: 뒤집히지 않은 목록은 손대지 않고 브라우저 기본 스크롤에 맡긴다
  it('inverted가 아니면 휠을 가로채지 않는다', () => {
    expect(wheel(false, -120)).toEqual({ scrollTop: 200, prevented: false });
  });
});
