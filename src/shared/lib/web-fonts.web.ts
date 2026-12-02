import bold from 'pretendard/dist/web/static/woff2/Pretendard-Bold.woff2';
import medium from 'pretendard/dist/web/static/woff2/Pretendard-Medium.woff2';
import regular from 'pretendard/dist/web/static/woff2/Pretendard-Regular.woff2';
import semibold from 'pretendard/dist/web/static/woff2/Pretendard-SemiBold.woff2';

import { fontName, fontWeight } from '@/shared/config/tokens';

// 웹 번들에서 폰트 import는 해시가 붙은 자산 URL이다(번들과 같이 오래 캐시된다).
// 네이티브가 임베드하는 OTF와 같은 전체 글리프의 woff2라 크기가 절반이다
const FACES: readonly (readonly [string, string])[] = [
  [fontWeight.regular, regular],
  [fontWeight.medium, medium],
  [fontWeight.semibold, semibold],
  [fontWeight.bold, bold],
];

/**
 * 같은 family에 weight마다 @font-face 하나 — UI는 네이티브와 같이 'Pretendard' + 숫자 fontWeight로 고른다.
 * swap: 받는 동안 글자를 비우지 않고 대체 글꼴(tokens의 웹 font-family)로 그린다
 */
export const fontFaceCss = (faces = FACES) =>
  faces
    .map(
      ([weight, url]) =>
        `@font-face{font-family:${JSON.stringify(fontName)};font-weight:${weight};font-display:swap;src:url(${JSON.stringify(url)}) format("woff2")}`,
    )
    .join('\n');

const STYLE_ID = 'pretendard-font-face';

/** 앱 시작 때 한 번. 다시 불려도(Fast Refresh) 한 벌만 둔다 */
export function installWebFonts() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = fontFaceCss();
  document.head.appendChild(style);
}
