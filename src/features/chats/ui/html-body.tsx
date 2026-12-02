import {
  type MixedStyleDeclaration,
  RenderHTMLConfigProvider,
  RenderHTMLSource,
  type RenderersProps,
  TRenderEngineProvider,
} from '@native-html/render';
import { type ReactNode, useMemo } from 'react';
import { Linking } from 'react-native';

import { colors, fontFamily, fontName, fontSize, tracking } from '@/shared/config/tokens';
import { useScreenWidth } from '@/shared/lib/screen-width';

import { safeHref, sanitizeHtml } from '../model/sanitize-html';

const BASE: MixedStyleDeclaration = {
  fontFamily,
  fontSize: fontSize.md.size,
  lineHeight: 21,
  letterSpacing: tracking(fontSize.md.size),
  color: colors.text3,
};
const TAGS: Record<string, MixedStyleDeclaration> = {
  p: { marginTop: 0, marginBottom: 4 },
  a: { color: colors.primaryStrong },
};
// 렌더러는 font-family 목록을 지원 글꼴 하나로 줄인다 — 이름을 목록으로 되돌려 웹의 대체 글꼴을 지킨다.
// 일반 family도 같은 목록(인라인 CSS를 끄고 허용 태그에 고정폭이 없어 본문은 BASE 글꼴만 쓴다)
const FALLBACK_FONTS = {
  [fontName]: fontFamily,
  'sans-serif': fontFamily,
  serif: fontFamily,
  monospace: fontFamily,
};
const RENDERERS_PROPS: Partial<RenderersProps> = {
  a: { onPress: (_, href) => void openSafe(href) },
};

async function openSafe(href: string) {
  const url = safeHref(href);
  if (url) await Linking.openURL(url).catch(() => undefined);
}

/** 방 하나에 엔진·설정 1벌(버블마다 만들면 렌더가 무겁다) */
export function HtmlProvider({ children }: { children: ReactNode }) {
  return (
    <TRenderEngineProvider
      baseStyle={BASE}
      tagsStyles={TAGS}
      fallbackFonts={FALLBACK_FONTS}
      enableCSSInlineProcessing={false}
    >
      <RenderHTMLConfigProvider renderersProps={RENDERERS_PROPS}>
        {children}
      </RenderHTMLConfigProvider>
    </TRenderEngineProvider>
  );
}

/** 서식 본문(FAQ 자동응답). 허용 태그만 남긴 DOM을 그린다 */
export function HtmlBody({ html }: { html: string }) {
  const width = useScreenWidth();
  const source = useMemo(() => ({ dom: sanitizeHtml(html) }), [html]);
  return <RenderHTMLSource source={source} contentWidth={width * 0.7} />;
}
