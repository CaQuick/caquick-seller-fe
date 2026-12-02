import { size, spacing } from '@/shared/config/tokens';

/**
 * 화면 바닥에서 토스트까지의 거리. 탭바(70 + 안전 영역)와 하단 CTA 바(.actbar)를 같은 값으로 넘는다.
 * 키보드가 열리면 안전 영역 대신 키보드 위에서 잰다(입력바가 키보드 위로 올라오는 화면이 있다)
 */
export const toastBottomOffset = (safeBottom: number, keyboardHeight: number) =>
  Math.max(safeBottom, keyboardHeight) + size.tabBar + spacing.lg;
