import { act, renderHook } from '@testing-library/react-native';
import { Dimensions, Platform } from 'react-native';

import { PHONE_MAX_WIDTH, useScreenWidth } from './screen-width';

const original = Dimensions.get('window');
const resize = (width: number) => Dimensions.set({ window: { ...original, width } });

describe('useScreenWidth', () => {
  afterEach(async () => {
    jest.restoreAllMocks();
    await act(() => resize(original.width));
  });

  it.each([
    [1280, PHONE_MAX_WIDTH],
    [PHONE_MAX_WIDTH, PHONE_MAX_WIDTH],
    [375, 375],
  ])('웹 화면 폭은 창 폭(%i)과 폰 폭 중 작은 값(%i)이다', async (window, expected) => {
    jest.replaceProperty(Platform, 'OS', 'web');
    resize(window);
    const { result } = await renderHook(() => useScreenWidth());
    expect(result.current).toBe(expected);
  });

  it('웹은 창 크기가 바뀌면 다시 계산한다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    resize(1280);
    const { result } = await renderHook(() => useScreenWidth());
    await act(() => resize(390));
    expect(result.current).toBe(390);
  });

  // 반증: 네이티브는 폰 폭보다 넓은 창(태블릿·가로)도 자르지 않는다
  it.each(['ios', 'android'] as const)('%s는 창 폭을 그대로 준다', async (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    resize(1024);
    const { result } = await renderHook(() => useScreenWidth());
    expect(result.current).toBe(1024);
  });
});
