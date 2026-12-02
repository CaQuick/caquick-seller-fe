import { fontFamily } from '@/shared/config/tokens';

import { installWebFonts as installNative } from './web-fonts';
import { fontFaceCss, installWebFonts } from './web-fonts.web';

/** jest(react-native-env)에는 DOM이 없다 — installWebFonts가 쓰는 만큼만 */
function fakeDocument() {
  const nodes: { id: string; textContent: string }[] = [];
  const doc = {
    getElementById: (id: string) => nodes.find((n) => n.id === id) ?? null,
    createElement: jest.fn(() => ({ id: '', textContent: '' })),
    head: { appendChild: (n: { id: string; textContent: string }) => nodes.push(n) },
  };
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true });
  return nodes;
}

describe('웹 폰트', () => {
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'document');
  });

  it('같은 family에 weight마다 @font-face를 하나씩 만든다', () => {
    expect(
      fontFaceCss([
        ['400', '/assets/Pretendard-Regular.abc.otf'],
        ['700', '/assets/Pretendard-Bold.def.otf'],
      ]),
    ).toBe(
      [
        '@font-face{font-family:"Pretendard";font-weight:400;font-display:block;src:url("/assets/Pretendard-Regular.abc.otf") format("opentype")}',
        '@font-face{font-family:"Pretendard";font-weight:700;font-display:block;src:url("/assets/Pretendard-Bold.def.otf") format("opentype")}',
      ].join('\n'),
    );
  });

  it('기본 목록은 UI가 쓰는 네 weight(400·500·600·700)를 토큰 family로 덮는다', () => {
    const css = fontFaceCss();
    expect([...css.matchAll(/font-weight:(\d+)/g)].map((m) => m[1])).toEqual([
      '400',
      '500',
      '600',
      '700',
    ]);
    expect(css.split('\n').every((rule) => rule.includes(`"${fontFamily}"`))).toBe(true);
  });

  it('웹은 head에 @font-face 스타일을 한 벌만 넣는다', () => {
    const nodes = fakeDocument();
    installWebFonts();
    installWebFonts();
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.textContent).toBe(fontFaceCss());
    expect(nodes[0]!.textContent.match(/@font-face/g)).toHaveLength(4);
  });

  // 반증: 네이티브는 빌드에 임베드한 폰트를 쓰므로 DOM에 닿지 않는다
  it('네이티브는 아무것도 하지 않는다', () => {
    expect(globalThis).not.toHaveProperty('document');
    expect(installNative()).toBeUndefined();
  });
});
