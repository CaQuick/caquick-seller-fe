import { fontName } from '@/shared/config/tokens';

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

  it('같은 family에 weight마다 woff2 @font-face를 하나씩 만들고 받는 동안 대체 글꼴로 그린다', () => {
    expect(
      fontFaceCss([
        ['400', '/assets/Pretendard-Regular.abc.woff2'],
        ['700', '/assets/Pretendard-Bold.def.woff2'],
      ]),
    ).toBe(
      [
        '@font-face{font-family:"Pretendard";font-weight:400;font-display:swap;src:url("/assets/Pretendard-Regular.abc.woff2") format("woff2")}',
        '@font-face{font-family:"Pretendard";font-weight:700;font-display:swap;src:url("/assets/Pretendard-Bold.def.woff2") format("woff2")}',
      ].join('\n'),
    );
  });

  // jest는 woff2 import를 파일 이름으로 준다(src/test/mocks/file-name.js)
  it('기본 목록은 UI가 쓰는 네 weight에 pretendard 패키지의 같은 굵기 woff2를 물린다', () => {
    const faces = [
      ...fontFaceCss().matchAll(/font-family:"(\w+)";font-weight:(\d+);.*url\("([^"]+)"\)/g),
    ].map(([, family, weight, url]) => [family, weight, url]);
    expect(faces).toEqual([
      [fontName, '400', 'Pretendard-Regular.woff2'],
      [fontName, '500', 'Pretendard-Medium.woff2'],
      [fontName, '600', 'Pretendard-SemiBold.woff2'],
      [fontName, '700', 'Pretendard-Bold.woff2'],
    ]);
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
