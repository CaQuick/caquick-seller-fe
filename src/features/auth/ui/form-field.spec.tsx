import { render, screen } from '@testing-library/react-native';
import { Platform, type StyleProp, StyleSheet, type TextStyle } from 'react-native';

import { AuthField } from './form-field';

const inputStyle = () =>
  StyleSheet.flatten(screen.getByLabelText('비밀번호').props.style as StyleProp<TextStyle>) ?? {};

describe('AuthField 웹 보정', () => {
  afterEach(() => jest.restoreAllMocks());

  // 웹 <input>이 고유 폭을 지키면 눈 버튼이 상자 밖으로 밀린다. 포커스 표시가 따로 없어 기본 외곽선은 남긴다
  it('웹은 입력칸이 눈 버튼 옆에서 줄어든다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await render(<AuthField label="비밀번호" secret />);
    expect(inputStyle()).toEqual({ minWidth: 0 });
  });

  // 반증: 네이티브 입력 스타일은 그대로다
  it('네이티브 입력칸에는 웹 보정이 없다', async () => {
    await render(<AuthField label="비밀번호" secret />);
    expect(inputStyle()).toEqual({});
  });
});
