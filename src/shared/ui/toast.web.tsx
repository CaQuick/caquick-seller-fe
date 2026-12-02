import { type CSSProperties } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Toaster, toast } from 'sonner';

import {
  colors,
  fontFamily,
  fontSize,
  fontWeight,
  radius,
  shadow,
  spacing,
  tracking,
} from '@/shared/config/tokens';
import { PHONE_MAX_WIDTH } from '@/shared/lib/screen-width';

import { Icon } from './icon';
import { toastBottomOffset } from './toast-offset';

/** 네이티브(sonner-native)와 같은 API. 웹 sonner에는 토스트 전체 onPress가 없어 문구를 버튼으로 그린다 */
export const showToast = {
  success: (message: string) => toast.success(message),
  error: (message: string) => toast.error(message),
  info: (message: string, onPress?: () => void) =>
    onPress
      ? toast(
          <button type="button" style={PRESSABLE_TITLE} onClick={onPress}>
            {message}
          </button>,
        )
      : toast(message),
  dismiss: () => toast.dismiss(),
};

// 버튼 기본 모양만 지운다(포커스 표시는 남긴다)
const PRESSABLE_TITLE: CSSProperties = {
  width: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  background: 'none',
  font: 'inherit',
  letterSpacing: 'inherit',
  color: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
};

/**
 * sonner는 position: fixed(창 기준)다. absolute로 바꿔 가장 가까운 RN View인 폰 폭 열 안에 놓고,
 * 넓은 창에서도 폭을 네이티브처럼 열 폭 - 좌우 여백으로 맞춘다
 */
const TOASTER_STYLE = {
  position: 'absolute',
  '--width': `${PHONE_MAX_WIDTH - spacing.gutter * 2}px`,
} as CSSProperties;

// 시안 .toast: 어두운 바탕·흰 14px·r12. 네이티브 TOAST_OPTIONS와 같은 값
const TOAST_OPTIONS = {
  style: {
    background: colors.toastBg,
    color: colors.toastText,
    border: 'none',
    borderRadius: radius.lg,
    padding: '12px 14px',
    gap: spacing.sm,
    boxShadow: shadow.css.toast,
    fontFamily,
    fontWeight: fontWeight.medium,
    fontSize: fontSize.base.size,
    lineHeight: `${fontSize.base.lineHeight}px`,
    letterSpacing: tracking(fontSize.base.size),
  } satisfies CSSProperties,
};

const TOAST_ICONS = {
  success: <Icon name="check" size={16} strokeWidth={3} color={colors.toastSuccess} />,
  error: <Icon name="alert" size={16} strokeWidth={2.4} color={colors.toastError} />,
  info: null,
};

/** 루트 Providers 안(폰 폭 열)에서 한 번. 웹에는 키보드 이벤트가 없어 안전 영역 기준으로만 잰다 */
export function AppToaster() {
  const offset = toastBottomOffset(useSafeAreaInsets().bottom, 0);
  return (
    <Toaster
      position="bottom-center"
      theme="dark"
      duration={2500}
      visibleToasts={2}
      offset={{ bottom: offset }}
      mobileOffset={{ bottom: offset, left: spacing.gutter, right: spacing.gutter }}
      style={TOASTER_STYLE}
      icons={TOAST_ICONS}
      toastOptions={TOAST_OPTIONS}
    />
  );
}
