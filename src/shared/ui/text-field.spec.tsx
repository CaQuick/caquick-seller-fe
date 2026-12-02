import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, type StyleProp, StyleSheet, type TextStyle } from 'react-native';

import { SelectField, TextField } from './text-field';

const inputStyle = (label: string) =>
  StyleSheet.flatten(screen.getByLabelText(label).props.style as StyleProp<TextStyle>) ?? {};

describe('TextField', () => {
  it('라벨이 접근성 라벨이 되고 입력이 onChangeText로 간다', async () => {
    const onChangeText = jest.fn();
    await render(
      <TextField
        label="상품명"
        sublabel="최대 30자"
        value=""
        onChangeText={onChangeText}
        suffix="원"
      />,
    );
    const input = screen.getByLabelText('상품명');
    await fireEvent.changeText(input, '딸기 케이크');
    expect(onChangeText).toHaveBeenCalledWith('딸기 케이크');
    expect(screen.getByText('원')).toBeTruthy();
    expect(screen.getByText('최대 30자')).toBeTruthy();
  });

  it('오류 문구를 보이고, 없으면 그리지 않는다', async () => {
    const view = await render(<TextField label="가격" error="숫자를 입력해 주세요." />);
    expect(screen.getByText('숫자를 입력해 주세요.')).toBeTruthy();
    await view.rerender(<TextField label="가격" error={null} />);
    expect(screen.queryByText('숫자를 입력해 주세요.')).toBeNull();
  });

  it('포커스·블러를 추적하면서 호출자 핸들러도 부른다', async () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    await render(<TextField label="상품명" onFocus={onFocus} onBlur={onBlur} />);
    const input = screen.getByLabelText('상품명');
    await fireEvent(input, 'focus', {});
    await fireEvent(input, 'blur', {});
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('멀티라인은 위 정렬, alignRight는 오른쪽 정렬, 읽기 전용은 비활성으로 드러난다', async () => {
    await render(
      <>
        <TextField label="설명" multiline />
        <TextField label="수량" alignRight />
        <TextField label="사업자번호" editable={false} value="123-45-67890" />
      </>,
    );
    expect(screen.getByLabelText('설명')).toHaveProp('textAlignVertical', 'top');
    expect(screen.getByLabelText('수량')).toHaveProp('textAlign', 'right');
    expect(screen.getByLabelText('사업자번호')).toBeDisabled();
    expect(screen.getByLabelText('설명')).toBeEnabled();
  });
});

describe('TextField 웹 보정', () => {
  afterEach(() => jest.restoreAllMocks());

  // 웹 <input>은 flex 행에서 고유 폭 아래로 줄지 않아 접미사를 상자 밖으로 민다(390폭에서 '원'이 안 보임).
  // 포커스는 테두리 색으로 보이므로 둥근 상자 안의 사각형 기본 외곽선은 끈다
  it('웹은 입력칸이 접미사 옆에서 줄어들고 브라우저 기본 외곽선을 끈다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<TextField label="가격" suffix="원" />);
    expect(inputStyle('가격')).toEqual({ minWidth: 0, outlineStyle: 'none' });
  });

  // 반증: 네이티브 입력 스타일은 그대로다
  it.each(['ios', 'android'] as const)('%s 입력칸에는 웹 보정이 없다', async (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    await render(<TextField label="가격" suffix="원" />);
    expect(inputStyle('가격')).toEqual({});
  });
});

describe('SelectField', () => {
  it('값이 없으면 placeholder를 값으로 알리고 누르면 onPress', async () => {
    const onPress = jest.fn();
    await render(<SelectField label="카테고리" onPress={onPress} />);
    const field = screen.getByRole('button', { name: '카테고리' });
    expect(field).toHaveAccessibilityValue({ text: '선택하세요' });
    await fireEvent.press(field);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('선택값을 보이고, disabled면 눌리지 않는다(반증)', async () => {
    const onPress = jest.fn();
    await render(<SelectField label="카테고리" value="크리스마스" disabled onPress={onPress} />);
    expect(screen.getByText('크리스마스')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '카테고리' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});
