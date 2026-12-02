import type { ConfigContext } from 'expo/config';

import appConfig from '../../app.config';

const config = appConfig({ config: {} } as ConfigContext);

describe('app.config', () => {
  // iOS 27 SDK 빌드는 UIScene 생명주기가 없으면 실행 직후 종료된다. 다른 게이트(lint·tsc·export·doctor)는
  // config plugin을 돌리지 않아 옵션이 빠져도 통과하므로, 15분짜리 iOS 빌드 전에 여기서 막는다.
  it('expo-build-properties로 iOS UIScene 생명주기를 켠다', () => {
    const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties');
    const options = (
      entry as [string, { ios?: { enableSceneSupport?: boolean } }] | undefined
    )?.[1];

    expect(options?.ios?.enableSceneSupport).toBe(true);
  });

  // pnpm export(--platform all)는 platforms를 따른다 — 웹이 빠지면 웹 번들 검사도 조용히 빠진다
  it('iOS·Android·웹을 대상으로 한다', () => {
    expect(config.platforms).toEqual(['ios', 'android', 'web']);
  });

  it('웹은 Metro로 SPA 한 장을 내보내고 한국어 문서·파비콘을 쓴다', () => {
    expect(config.web).toEqual({
      output: 'single',
      bundler: 'metro',
      favicon: './assets/favicon.png',
      lang: 'ko',
    });
    expect(config.name).toBe('케이퀵 판매자');
  });
});
