import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { cn } from '@/shared/lib/cn';

import { Switch } from './switch';
import { TimePickerModal, type TimePickerProps } from './time-picker';

interface Props {
  /** 요일('월') 또는 '시작' 같은 라벨 */
  label: string;
  /** 일요일은 빨간 라벨 */
  sunday?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  start: string;
  end: string;
  onChange: (range: { start: string; end: string }) => void;
  closedLabel?: string;
  minuteInterval?: TimePickerProps['minuteInterval'];
}

/** 영업시간 행(.timerow): 라벨 · 시작 ~ 종료 · 스위치. 끄면 시간 대신 '휴무' */
export function TimeRow({
  label,
  sunday = false,
  open,
  onOpenChange,
  start,
  end,
  onChange,
  closedLabel = '휴무',
  minuteInterval,
}: Props) {
  const [editing, setEditing] = useState<'start' | 'end' | null>(null);
  const field = (which: 'start' | 'end') => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${which === 'start' ? '시작' : '종료'} 시각`}
      accessibilityValue={{ text: which === 'start' ? start : end }}
      onPress={() => setEditing(which)}
      className="h-11 flex-1 items-center justify-center rounded-sm border border-border bg-surface px-2.5"
    >
      <Text className="font-sans text-md tracking-tight text-ink">
        {which === 'start' ? start : end}
      </Text>
    </Pressable>
  );
  return (
    <View className="flex-row items-center gap-2">
      <Text
        className={cn(
          'w-9 font-sans text-base font-semibold',
          sunday ? 'text-danger' : 'text-text2',
        )}
      >
        {label}
      </Text>
      {open ? (
        <>
          {field('start')}
          <Text className="w-3.5 text-center font-sans text-base text-muted">~</Text>
          {field('end')}
        </>
      ) : (
        <Text className="h-11 flex-1 pl-0.5 font-sans text-base leading-[44px] text-muted">
          {closedLabel}
        </Text>
      )}
      <View className="w-10 items-end">
        <Switch value={open} onValueChange={onOpenChange} accessibilityLabel={`${label} 영업`} />
      </View>
      {editing ? (
        <TimePickerModal
          title={`${label} ${editing === 'start' ? '시작' : '종료'} 시각`}
          value={editing === 'start' ? start : end}
          minuteInterval={minuteInterval}
          onDone={(hm) => {
            setEditing(null);
            if (hm) onChange({ start, end, [editing]: hm });
          }}
        />
      ) : null}
    </View>
  );
}
