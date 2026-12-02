import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type * as MockTokens from '@/shared/config/tokens';
import { fontFamilyFor } from '@/shared/config/tokens';

import { HtmlBody, HtmlProvider } from './html-body';

// jest는 ios 번들로 변환한다 — 웹 번들의 토큰(대체 글꼴까지 이은 font-family)으로 바꿔 본다
jest.mock('@/shared/config/tokens', () => {
  const actual = jest.requireActual<typeof MockTokens>('@/shared/config/tokens');
  return { ...actual, fontFamily: actual.fontFamilyFor('web') };
});

const renderBody = (html: string) =>
  render(
    <HtmlProvider>
      <HtmlBody html={html} />
    </HtmlProvider>,
  );

describe('HtmlBody(웹)', () => {
  // 렌더러는 font-family 목록을 지원 글꼴 하나로 줄인다 — 목록째 지원 목록에 넣으면 글꼴이 통째로 빠진다
  it('웹 font-family 목록(대체 글꼴 포함)을 줄이지 않고 글자에 준다', async () => {
    await renderBody('<p>안내</p>');
    expect(StyleSheet.flatten(screen.getByText('안내').props.style)).toMatchObject({
      fontFamily: fontFamilyFor('web'),
    });
  });
});
