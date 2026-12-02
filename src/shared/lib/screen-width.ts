import { Platform, useWindowDimensions } from 'react-native';

/** 웹은 넓은 창에서도 화면을 가운데 이 폭의 열로 그린다(PhoneColumn) */
export const PHONE_MAX_WIDTH = 430;

/** 화면 폭. 웹은 창 폭이 아니라 폰 폭 열의 폭이다 */
export function useScreenWidth() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' ? Math.min(width, PHONE_MAX_WIDTH) : width;
}
