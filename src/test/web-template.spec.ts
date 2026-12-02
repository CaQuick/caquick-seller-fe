import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const html = readFileSync(join(__dirname, '../../public/index.html'), 'utf8');
const meta = (name: string) =>
  new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"`).exec(html)?.[1]?.split(/,\s*/);

describe('웹 문서 템플릿(public/index.html)', () => {
  // iOS Safari는 16px 미만 입력란에 포커스하면 화면을 확대하고 되돌리지 않는다
  it('viewport는 기기 폭·1배에 최대 1배를 더한다', () => {
    expect(meta('viewport')).toEqual([
      'width=device-width',
      'initial-scale=1',
      'maximum-scale=1',
      'shrink-to-fit=no',
    ]);
  });

  it('검색 노출을 막는다', () => {
    expect(meta('robots')).toEqual(['noindex', 'nofollow']);
  });
});
