import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';

import { colors } from '@/shared/config/tokens';

import { Button } from './button';

const pad = (n: number) => String(n).padStart(2, '0');
/** 'HH:mm' ↔ 피커 Date. 시각만 다루므로 기기 시간대를 그대로 쓴다 */
export const hmToDate = (hm: string) => {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  return new Date(2000, 0, 1, h, m);
};
export const dateToHm = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

export interface TimePickerProps {
  value: string;
  title: string;
  minuteInterval?: 1 | 5 | 10 | 15 | 30;
  /** 고른 'HH:mm', 취소면 null */
  onDone: (hm: string | null) => void;
}

/** Android는 네이티브 시간 대화상자, iOS는 모달 안 스피너 + 완료(웹은 time-picker.web.tsx) */
export function TimePickerModal({ value, title, minuteInterval, onDone }: TimePickerProps) {
  const [draft, setDraft] = useState(value);
  if (Platform.OS === 'android') {
    return (
      <DateTimePicker
        mode="time"
        is24Hour
        value={hmToDate(value)}
        minuteInterval={minuteInterval}
        onValueChange={(_, date) => onDone(dateToHm(date))}
        onDismiss={() => onDone(null)}
      />
    );
  }
  return (
    <Modal transparent animationType="fade" onRequestClose={() => onDone(null)}>
      <Pressable accessibilityLabel="닫기" className="flex-1 bg-dim" onPress={() => onDone(null)} />
      <View className="rounded-t-sheet bg-surface px-5 pb-8 pt-4">
        <Text
          accessibilityRole="header"
          className="text-center font-sans text-lg font-semibold text-text"
        >
          {title}
        </Text>
        <DateTimePicker
          testID="time-picker"
          mode="time"
          display="spinner"
          locale="ko-KR"
          value={hmToDate(draft)}
          minuteInterval={minuteInterval}
          textColor={colors.text}
          onValueChange={(_, date) => setDraft(dateToHm(date))}
        />
        <Button title="완료" onPress={() => onDone(draft)} />
      </View>
    </Modal>
  );
}
