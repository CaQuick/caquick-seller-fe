import { render, screen } from '@testing-library/react-native';
import { Platform, type StyleProp, StyleSheet, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CHATS_COPY } from '../model/copy';
import { ChatInputBar } from './chat-input-bar';

const inputStyle = () =>
  StyleSheet.flatten(
    screen.getByLabelText(CHATS_COPY.inputPlaceholder).props.style as StyleProp<TextStyle>,
  ) ?? {};

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, bottom: 0, left: 0, right: 0 },
};
const renderBar = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ChatInputBar sending={false} onSend={jest.fn()} />
    </SafeAreaProvider>,
  );

describe('ChatInputBar 웹 보정', () => {
  afterEach(() => jest.restoreAllMocks());

  // 웹 <textarea>가 고유 폭을 지키면 보내기 버튼이 줄 밖으로 밀린다. 포커스 표시가 따로 없어 기본 외곽선은 남긴다
  it('웹은 입력칸이 보내기 버튼 옆에서 줄어든다', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await renderBar();
    expect(inputStyle()).toEqual({ minWidth: 0 });
  });

  // 반증: 네이티브 입력 스타일은 그대로다
  it('네이티브 입력칸에는 웹 보정이 없다', async () => {
    await renderBar();
    expect(inputStyle()).toEqual({});
  });
});
