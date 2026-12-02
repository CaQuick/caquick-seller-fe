import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet } from 'react-native';

import { SearchBar } from './search-bar';

describe('SearchBar', () => {
  it('placeholder가 접근성 이름이 되고 입력이 onChangeText로 간다', async () => {
    const onChangeText = jest.fn();
    await render(
      <SearchBar value="" onChangeText={onChangeText} placeholder="주문자·상품명 검색" />,
    );
    await fireEvent.changeText(screen.getByLabelText('주문자·상품명 검색'), '김다은');
    expect(onChangeText).toHaveBeenCalledWith('김다은');
  });

  it('값이 있으면 지우기 버튼이 빈 문자열을 넘기고, 없으면 버튼이 없다(반증)', async () => {
    const onChangeText = jest.fn();
    const view = await render(
      <SearchBar value="청라" onChangeText={onChangeText} accessibilityLabel="지역 검색" />,
    );
    await fireEvent.press(screen.getByRole('button', { name: '검색어 지우기' }));
    expect(onChangeText).toHaveBeenCalledWith('');
    await view.rerender(
      <SearchBar value="" onChangeText={onChangeText} accessibilityLabel="지역 검색" />,
    );
    expect(screen.queryByRole('button', { name: '검색어 지우기' })).toBeNull();
  });

  // 웹 <input>이 고유 폭을 지키면 지우기 ×가 상자 밖으로 밀린다. 포커스 표시가 따로 없어 기본 외곽선은 남긴다
  it('웹은 입력칸이 옆 버튼 옆에서 줄어들고, 네이티브는 그대로다(반증)', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    const view = await render(
      <SearchBar value="청라" onChangeText={jest.fn()} placeholder="검색" />,
    );
    expect(StyleSheet.flatten(screen.getByLabelText('검색').props.style)).toEqual({ minWidth: 0 });
    os.replaceValue('ios');
    await view.rerender(<SearchBar value="청라" onChangeText={jest.fn()} placeholder="검색" />);
    expect(StyleSheet.flatten(screen.getByLabelText('검색').props.style) ?? {}).toEqual({});
    os.restore();
  });

  // 웹(react-native-web)은 hitSlop을 무시해 × 글자(약 11px)만 눌렸다
  it('반증: 지우기 ×는 패딩 8로 웹에서도 넓게 눌리고, 음수 마진으로 자리를 지키며 네이티브 영역은 그대로다', async () => {
    await render(
      <SearchBar value="청라" onChangeText={jest.fn()} accessibilityLabel="지역 검색" />,
    );
    const clear = screen.getByRole('button', { name: '검색어 지우기' });
    expect(clear.props.className).toBe('-m-2 p-2');
    // 패딩 8 + hitSlop 5 = 예전 hitSlop 13
    expect(clear).toHaveProp('hitSlop', 5);
  });
});
