import { type CSSProperties, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fontFamily, fontSize, fontWeight, radius, size } from '@/shared/config/tokens';
import { PHONE_MAX_WIDTH } from '@/shared/lib/screen-width';

import { Button } from './button';
import type { TimePickerProps } from './time-picker';

/**
 * 시간 입력 값('HH:mm', 초가 붙으면 'HH:mm:ss') → 분 단위 배수로 내린 'HH:mm'. 비었거나 형식이 다르면 null.
 * 브라우저는 step을 검증 힌트로만 써서 키보드로는 아무 분이나 들어온다. 내림이라 23:59가 다음 날로 넘어가지 않는다
 */
export function snapHm(raw: string, minuteInterval = 1): string | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(raw);
  if (!match) return null;
  const minute = Number(match[2]);
  return `${match[1]}:${String(minute - (minute % minuteInterval)).padStart(2, '0')}`;
}

/** 웹: 네이티브 피커가 없어 브라우저 시간 입력으로 고른다. iOS처럼 완료를 눌러야 반영하고 바깥을 누르면 취소 */
export function TimePickerModal({ value, title, minuteInterval = 1, onDone }: TimePickerProps) {
  const [draft, setDraft] = useState(value);
  const picked = snapHm(draft, minuteInterval);
  return (
    <Modal transparent animationType="fade" onRequestClose={() => onDone(null)}>
      <Pressable
        accessibilityLabel="닫기"
        style={StyleSheet.absoluteFill}
        className="bg-dim"
        onPress={() => onDone(null)}
      />
      {/* 모달은 body 전체 폭으로 뜬다 — 시트만 폰 폭 열에 맞춘다 */}
      <View style={styles.column}>
        <View className="rounded-t-sheet bg-surface px-5 pb-8 pt-4">
          <Text
            accessibilityRole="header"
            className="text-center font-sans text-lg font-semibold text-text"
          >
            {title}
          </Text>
          <input
            type="time"
            aria-label={title}
            autoFocus
            step={minuteInterval * 60}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            style={INPUT}
          />
          <Button title="완료" disabled={!picked} onPress={() => onDone(picked)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
    width: '100%',
    maxWidth: PHONE_MAX_WIDTH,
    alignSelf: 'center',
    justifyContent: 'flex-end',
    pointerEvents: 'box-none',
  },
});

// 테두리는 안쪽 그림자로 그려 폭 100%를 넘기지 않는다
const INPUT: CSSProperties = {
  width: '100%',
  height: size.field,
  margin: '16px 0 20px',
  padding: 0,
  border: 0,
  boxShadow: `inset 0 0 0 1px ${colors.border}`,
  borderRadius: radius.sm,
  background: colors.surface,
  color: colors.text,
  fontFamily,
  fontSize: fontSize['3xl'].size,
  fontWeight: fontWeight.semibold,
  textAlign: 'center',
};
