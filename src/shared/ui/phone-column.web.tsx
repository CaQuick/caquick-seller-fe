import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/shared/config/tokens';
import { PHONE_MAX_WIDTH } from '@/shared/lib/screen-width';

/**
 * 넓은 창에서도 폰 화면 그대로 — 가운데 폰 폭 열, 바깥은 연회색.
 * 열 안의 absolute 요소(시트 포털·토스트·스플래시)는 창이 아니라 열을 기준으로 놓인다.
 * RN Modal은 document.body로 포털되므로 모달 내용도 이것으로 감싼다
 */
export function PhoneColumn({ children }: { children: ReactNode }) {
  return (
    <View style={styles.outer}>
      <View testID="phone-column" style={styles.column}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, height: '100%', alignItems: 'center', backgroundColor: colors.grayBg },
  column: {
    flex: 1,
    width: '100%',
    maxWidth: PHONE_MAX_WIDTH,
    backgroundColor: colors.bg,
    overflow: 'hidden',
  },
});
