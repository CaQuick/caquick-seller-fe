import { fontFamily, fontWeight } from '@/shared/config/tokens';

import bold from '../../../assets/fonts/Pretendard-Bold.otf';
import medium from '../../../assets/fonts/Pretendard-Medium.otf';
import regular from '../../../assets/fonts/Pretendard-Regular.otf';
import semibold from '../../../assets/fonts/Pretendard-SemiBold.otf';

// 웹 번들에서 폰트 import는 해시가 붙은 자산 URL이다(번들과 같이 오래 캐시된다)
const FACES: readonly (readonly [string, string])[] = [
  [fontWeight.regular, regular],
  [fontWeight.medium, medium],
  [fontWeight.semibold, semibold],
  [fontWeight.bold, bold],
];

/**
 * 같은 family에 weight마다 @font-face 하나 — UI는 네이티브와 같이 'Pretendard' + 숫자 fontWeight로 고른다.
 * block: 내려받는 짧은 동안 기본 세리프로 그렸다가 바뀌는 깜빡임보다 잠깐 비워 두는 편이 낫다
 */
export const fontFaceCss = (faces = FACES) =>
  faces
    .map(
      ([weight, url]) =>
        `@font-face{font-family:${JSON.stringify(fontFamily)};font-weight:${weight};font-display:block;src:url(${JSON.stringify(url)}) format("opentype")}`,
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
