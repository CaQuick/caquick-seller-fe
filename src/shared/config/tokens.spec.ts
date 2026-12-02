import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import {
  colors,
  fontFamily,
  fontFamilyFor,
  fontName,
  fontSize,
  gradient,
  radius,
  shadow,
  tracking,
} from './tokens';

const ROOT = join(__dirname, '../../..');
const HEX = /#[0-9a-fA-F]{3,8}\b/;

function listSources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'generated' ? [] : listSources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.spec\.tsx?$/.test(name) ? [p] : [];
  });
}

describe('디자인 토큰', () => {
  it('색은 hex 또는 rgba 문자열이고 반경·글자 크기는 양의 정수다', () => {
    for (const value of Object.values(colors)) expect(value).toMatch(/^(#[0-9A-F]{6}|rgba\(.+\))$/);
    for (const value of Object.values(radius))
      expect(Number.isInteger(value) && value > 0).toBe(true);
    for (const { size, lineHeight } of Object.values(fontSize))
      expect(lineHeight).toBeGreaterThan(size);
  });

  it('홈 히어로는 시안 CSS의 45deg 4단 그라디언트와 0 4px 14px 6% 그림자다', () => {
    expect(gradient.hero).toEqual({
      angle: 45,
      stops: [
        [0, '#D8D3FF'],
        [0.4, '#F6F5FF'],
        [0.6, '#FBFBFE'],
        [1, '#F5F5EB'],
      ],
    });
    expect(shadow.native.hero).toMatchObject({
      shadowOpacity: 0.06,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
    });
    expect(colors.homeTabFill).toBe('#E8E4FF');
  });

  it('tracking은 글자 크기에 em 비율을 곱한 px를 준다(기본 -0.01em)', () => {
    expect(tracking(14)).toBe(-0.14);
    expect(tracking(16, -0.02)).toBe(-0.32);
    expect(tracking(24, 0)).toBe(0);
  });

  it('웹 font-family는 Pretendard 뒤에 산세리프 시스템 글꼴을 잇고, 네이티브는 임베드한 이름 하나다', () => {
    const web = fontFamilyFor('web').split(/,\s*/);
    expect(web[0]).toBe(fontName);
    expect(web.at(-1)).toBe('sans-serif');
    expect(web).toEqual(expect.arrayContaining(['"Apple SD Gothic Neo"', '"Malgun Gothic"']));
    for (const os of ['ios', 'android', undefined]) expect(fontFamilyFor(os)).toBe(fontName);
    // jest는 ios 번들로 변환한다(EXPO_OS)
    expect(fontFamily).toBe(fontName);
  });

  // NativeWind는 플랫폼마다 tailwind 설정을 따로 읽는다 — font-sans와 TS 스타일이 같은 목록이어야 웹에서 글꼴이 섞이지 않는다
  it.each(['web', 'ios', 'android'])(
    'tailwind font-sans는 %s에서 토큰과 같은 font-family다',
    (os) => {
      const prev = process.env.NATIVEWIND_OS;
      process.env.NATIVEWIND_OS = os;
      let sans: unknown;
      jest.isolateModules(() => {
        sans = jest.requireActual<{ theme: { extend: { fontFamily: { sans: unknown } } } }>(
          '../../../tailwind.config.js',
        ).theme.extend.fontFamily.sans;
      });
      if (prev === undefined) delete process.env.NATIVEWIND_OS;
      else process.env.NATIVEWIND_OS = prev;
      expect(sans).toEqual([fontFamilyFor(os)]);
    },
  );

  // hex는 tokens.ts 한 곳에만(D8). 검사기가 실제로 잡는지 tokens.ts 자신으로 반증한다
  it('색 hex 리터럴은 tokens.ts 밖(src·app)에 없다', () => {
    const files = [...listSources(join(ROOT, 'src')), ...listSources(join(ROOT, 'app'))];
    const tokensFile = join(__dirname, 'tokens.ts');
    expect(files).toContain(tokensFile);
    expect(HEX.test(readFileSync(tokensFile, 'utf8'))).toBe(true);
    const offenders = files
      .filter((f) => f !== tokensFile && HEX.test(readFileSync(f, 'utf8')))
      .map((f) => relative(ROOT, f));
    expect(offenders).toEqual([]);
  });
});
