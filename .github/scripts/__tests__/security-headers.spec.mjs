import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// add_header는 1줄에 끝나야 한다: 따옴표 안에서 줄이 바뀌면 nginx가 값에 개행을 넣어 보내고 cloudflared가 502를 낸다.
// nginx -t는 이를 막지 못한다. 이름, 큰따옴표 값, (always), 세미콜론이 한 줄에 다 있어야 한다
const DIRECTIVE = /^\s*add_header\s+[\w-]+\s+"[^"]*"(?:\s+always)?;$/;

/** add_header가 든 주석 아닌 줄 중 그 줄 하나가 지시어 1개가 아닌 줄 번호 */
const violations = (text) =>
  text
    .split('\n')
    .flatMap((line, i) =>
      !/^\s*#/.test(line) && /\badd_header\b/.test(line) && !DIRECTIVE.test(line) ? [i + 1] : [],
    );

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

const cases = [
  ['한 줄 지시어는 통과', 'add_header X-Frame-Options "DENY" always;', []],
  ['들여쓴 location 안 지시어도 통과', '    add_header Cache-Control "no-cache";', []],
  ['주석은 보지 않는다', '# add_header A "따옴표" 안 줄바꿈 금지\n\nadd_header A "b" always;', []],
  [
    'CSP 값을 따옴표 안에서 두 줄로 나누면 실패',
    `add_header Content-Security-Policy "default-src 'self';\n  script-src 'self'" always;`,
    [1],
  ],
  ['이름과 값을 두 줄로 나누면 실패', 'add_header X-Frame-Options\n  "DENY" always;', [1]],
  ['always 앞에서 줄을 바꾸면 실패', 'add_header X-Frame-Options "DENY"\n  always;', [1]],
  ['세미콜론이 없으면 실패', 'add_header X-Frame-Options "DENY" always', [1]],
  ['따옴표가 닫히지 않으면 실패', 'add_header X-Frame-Options "DENY always;', [1]],
  ['한 줄에 지시어 2개면 실패', 'add_header A "a" always; add_header B "b" always;', [1]],
  ['다른 글 뒤에 붙은 지시어도 실패', '찾는다. add_header A "a" always;', [1]],
  [
    '여러 줄 중 나뉜 지시어의 첫 줄만 잡는다',
    'add_header A "a" always;\nadd_header B "b;\n c" always;\nadd_header C "c" always;',
    [2],
  ],
];

for (const [name, input, expected] of cases) {
  test(name, () => assert.deepEqual(violations(input), expected));
}

test('security-headers.inc의 보안 헤더 6개가 모두 한 줄 지시어다', () => {
  const text = read('infra/security-headers.inc');
  assert.deepEqual(violations(text), []);
  assert.deepEqual(
    [...text.matchAll(/^add_header (\S+)/gm)].map((m) => m[1]),
    [
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'X-Robots-Tag',
      'Content-Security-Policy',
    ],
  );
});

test('nginx.conf의 add_header도 한 줄 지시어다', () => {
  const text = read('infra/nginx.conf');
  assert.equal(text.match(/^\s*add_header\b/gm)?.length, 3);
  assert.deepEqual(violations(text), []);
});
