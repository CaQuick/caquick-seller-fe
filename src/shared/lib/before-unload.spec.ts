import { renderHook } from '@testing-library/react-native';

import { useBeforeUnload as useNative } from './before-unload';
import { useBeforeUnload } from './before-unload.web';

type Listener = (e: { preventDefault: () => void; returnValue?: unknown }) => void;

/** jest(react-native-env)에는 window 이벤트가 없다 — 훅이 쓰는 만큼만 */
function fakeWindow() {
  const listeners = new Set<Listener>();
  const win = {
    addEventListener: jest.fn(
      (type: string, l: Listener) => type === 'beforeunload' && listeners.add(l),
    ),
    removeEventListener: jest.fn((_: string, l: Listener) => listeners.delete(l)),
  };
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true });
  /** 브라우저가 떠나기 전에 부르는 것처럼. 확인 창을 띄우라고 했으면 true */
  const unload = () => {
    const e = { preventDefault: jest.fn(), returnValue: undefined as unknown };
    listeners.forEach((l) => l(e));
    return e.preventDefault.mock.calls.length > 0 && e.returnValue === true;
  };
  return { win, listeners, unload };
}

describe('useBeforeUnload', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it('웹: 켜져 있는 동안만 새로고침·탭 닫기 확인을 띄운다', async () => {
    const { listeners, unload } = fakeWindow();
    const hook = await renderHook(({ on }: { on: boolean }) => useBeforeUnload(on), {
      initialProps: { on: false },
    });
    expect(listeners.size).toBe(0);
    expect(unload()).toBe(false);

    await hook.rerender({ on: true });
    expect(listeners.size).toBe(1);
    expect(unload()).toBe(true);

    await hook.rerender({ on: false });
    expect(listeners.size).toBe(0);
    expect(unload()).toBe(false);
  });

  it('웹: 화면이 내려가면 확인을 거둔다', async () => {
    const { win, listeners } = fakeWindow();
    const hook = await renderHook(() => useBeforeUnload(true));
    expect(win.addEventListener).toHaveBeenCalledTimes(1);
    await hook.unmount();
    expect(listeners.size).toBe(0);
  });

  // 반증: 리스너를 화면끼리 공유하면 브라우저가 한 벌로 합쳐, 미리보기가 거두는 순간 기본 화면 경고도 사라진다
  it('웹: 두 화면이 함께 켜 두면 한쪽이 거둬도 다른 쪽 경고는 남는다', async () => {
    const { listeners, unload } = fakeWindow();
    const basic = await renderHook(() => useBeforeUnload(true));
    const preview = await renderHook(({ on }: { on: boolean }) => useBeforeUnload(on), {
      initialProps: { on: true },
    });
    expect(listeners.size).toBe(2);

    await preview.rerender({ on: false });
    expect(unload()).toBe(true);

    await basic.unmount();
    expect(unload()).toBe(false);
  });

  // 반증: 네이티브는 window에 닿지 않는다(화면 안 이탈은 확인 시트가 맡는다)
  it('네이티브는 아무것도 하지 않는다', async () => {
    const { win } = fakeWindow();
    await renderHook(() => useNative(true));
    expect(win.addEventListener).not.toHaveBeenCalled();
  });
});
