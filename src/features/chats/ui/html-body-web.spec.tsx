import { RenderHTMLSource } from '@native-html/render';
import { render, screen } from '@testing-library/react-native';
import type * as MockReact from 'react';
import { StyleSheet } from 'react-native';

import type * as MockTokens from '@/shared/config/tokens';
import { fontFamilyFor } from '@/shared/config/tokens';
import * as screenWidth from '@/shared/lib/screen-width';

import { HtmlBody, HtmlProvider } from './html-body';

// jest는 ios 번들로 변환한다 — 웹 번들의 토큰(대체 글꼴까지 이은 font-family)으로 바꿔 본다
jest.mock('@/shared/config/tokens', () => {
  const actual = jest.requireActual<typeof MockTokens>('@/shared/config/tokens');
  return { ...actual, fontFamily: actual.fontFamilyFor('web') };
});
// 렌더러에 넘긴 contentWidth를 보려고 감싼다
jest.mock('@native-html/render', () => {
  const actual = jest.requireActual<Record<string, unknown>>('@native-html/render');
  const { createElement } = jest.requireActual<typeof MockReact>('react');
  return {
    ...actual,
    RenderHTMLSource: jest.fn((props: object) =>
      createElement(actual.RenderHTMLSource as MockReact.FC, props),
    ),
  };
});

const renderBody = (html: string) =>
  render(
    <HtmlProvider>
      <HtmlBody html={html} />
    </HtmlProvider>,
  );

describe('HtmlBody(웹)', () => {
  afterEach(() => jest.restoreAllMocks());

  // 웹은 창이 넓어도 폰 폭 열 안에 그린다 — 창 폭(useWindowDimensions)을 쓰면 본문 폭이 열을 넘는다
  it('본문 폭은 화면 폭(useScreenWidth)의 70%다', async () => {
    jest.spyOn(screenWidth, 'useScreenWidth').mockReturnValue(430);
    await renderBody('<p>안내</p>');
    expect(jest.mocked(RenderHTMLSource).mock.calls.at(-1)?.[0]).toMatchObject({
      contentWidth: 430 * 0.7,
    });
  });

  // 렌더러는 font-family 목록을 지원 글꼴 하나로 줄인다 — 목록째 지원 목록에 넣으면 글꼴이 통째로 빠진다
  it('웹 font-family 목록(대체 글꼴 포함)을 줄이지 않고 글자에 준다', async () => {
    await renderBody('<p>안내</p>');
    expect(StyleSheet.flatten(screen.getByText('안내').props.style)).toMatchObject({
      fontFamily: fontFamilyFor('web'),
    });
  });
});
