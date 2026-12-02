import { Platform, type TextStyle } from 'react-native';

// 웹 <input>·<textarea>는 flex 행에서 고유 폭(min-width: auto) 아래로 줄지 않아 옆 요소(접미사·버튼)를 상자 밖으로 민다
const FIT: TextStyle = { minWidth: 0 };
// RN 타입의 outlineStyle에는 CSS 값 'none'이 없다
const FIT_NO_OUTLINE = { minWidth: 0, outlineStyle: 'none' } as unknown as TextStyle;

/**
 * 행 안 입력칸의 웹 보정(네이티브는 undefined).
 * ownFocus: 테두리 색으로 포커스를 보이는 입력이라 사각형 기본 외곽선을 끈다. 자체 표시가 없으면 접근성 때문에 남긴다
 */
export function webInputStyle(ownFocus = false) {
  if (Platform.OS !== 'web') return undefined;
  return ownFocus ? FIT_NO_OUTLINE : FIT;
}
