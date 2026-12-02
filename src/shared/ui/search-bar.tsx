import { Pressable, Text, TextInput, type TextInputProps, View } from 'react-native';

import { colors } from '@/shared/config/tokens';
import { cn } from '@/shared/lib/cn';

import { Icon } from './icon';
import { webInputStyle } from './web-input';

interface Props extends Omit<TextInputProps, 'style' | 'className' | 'value' | 'onChangeText'> {
  value: string;
  onChangeText: (text: string) => void;
  /** 접근성 이름. 없으면 placeholder */
  accessibilityLabel?: string;
  className?: string;
}

/** 검색바(.search, 44 r10). 값이 있으면 지우기 × */
export function SearchBar({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  className,
  ...input
}: Props) {
  return (
    <View className={cn('h-11 flex-row items-center gap-2 rounded-md bg-gray2 px-3.5', className)}>
      <Icon name="search" size={18} color={colors.muted} />
      <TextInput
        {...input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        placeholderTextColor={colors.placeholder}
        cursorColor={colors.caret}
        selectionColor={colors.caret}
        returnKeyType="search"
        style={webInputStyle()}
        className="h-full flex-1 font-sans text-md tracking-tight text-text"
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="검색어 지우기"
          onPress={() => onChangeText('')}
          // 웹은 hitSlop을 무시해 패딩으로 누르는 영역을 넓히고 음수 마진으로 자리를 지킨다. 네이티브는 패딩 8 + hitSlop 5 = 예전 13
          hitSlop={5}
          className="-m-2 p-2"
        >
          <Text className="font-sans text-2xl text-placeholder2">×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
