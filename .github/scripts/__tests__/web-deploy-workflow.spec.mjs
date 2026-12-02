import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

// Web Deploy의 'main 끝' 단계를 워크플로에서 그대로 꺼내 가짜 gh로 돌린다
const workflow = readFileSync(new URL('../../workflows/web-deploy.yml', import.meta.url), 'utf8');

function extractStep(name) {
  const lines = workflow.split('\n');
  const start = lines.findIndex((l) => l.trim() === `- name: ${name}`);
  assert.ok(start >= 0, `단계 없음: ${name}`);
  const next = lines.findIndex((l, i) => i > start && /^\s+- name: /.test(l));
  const body = lines.slice(start + 1, next < 0 ? undefined : next);
  const env = {};
  for (const l of body) {
    const m = /^\s+([A-Z_]+): \$\{\{ ([\w.]+) \}\}$/.exec(l);
    if (m) env[m[1]] = m[2];
  }
  const runAt = body.findIndex((l) => /^\s+run: \|$/.test(l));
  const indent = body[runAt + 1].search(/\S/);
  const run = [];
  for (const l of body.slice(runAt + 1)) {
    if (l.trim() && l.search(/\S/) < indent) break;
    run.push(l.slice(indent));
  }
  return { env, run: run.join('\n') };
}

const step = extractStep('Skip if not the current main head');
const REPO = 'CaQuick/caquick-seller-fe';
const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);

/** headSha·eventSha: 이벤트에 박힌 값, mainHead: API가 돌려줄 지금 main 끝(null이면 조회 실패) */
function runStep({ headSha, eventSha }, mainHead) {
  const ctx = {
    'github.token': 'token',
    'github.repository': REPO,
    'github.event.workflow_run.head_sha': headSha,
    'github.sha': eventSha,
  };
  const dir = mkdtempSync(join(tmpdir(), 'web-deploy-'));
  const gh = join(dir, 'gh');
  const answer = mainHead ? `echo ${mainHead}` : 'exit 1';
  writeFileSync(
    gh,
    `#!/bin/sh\n[ "$*" = "api repos/${REPO}/commits/main --jq .sha" ] || exit 2\n${answer}\n`,
  );
  chmodSync(gh, 0o755);
  const githubEnv = join(dir, 'github-env');
  writeFileSync(githubEnv, '');
  const env = { PATH: `${dir}:${process.env.PATH}`, GITHUB_ENV: githubEnv };
  for (const [key, expr] of Object.entries(step.env)) {
    assert.ok(expr in ctx, `모르는 식: ${expr}`);
    env[key] = ctx[expr];
  }
  const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step.run], {
    env,
    encoding: 'utf8',
  });
  const skipped = readFileSync(githubEnv, 'utf8').includes('SKIP_DEPLOY=1');
  rmSync(dir, { recursive: true, force: true });
  return { status: r.status, skipped };
}

test('옛 실행을 Re-run하면 이벤트의 sha가 옛 main 끝이어도 지금 main 끝과 달라 건너뛴다', () => {
  assert.deepEqual(runStep({ headSha: OLD, eventSha: OLD }, NEW), { status: 0, skipped: true });
});

test('늦게 끝난 옛 커밋 빌드는 건너뛴다', () => {
  assert.deepEqual(runStep({ headSha: OLD, eventSha: NEW }, NEW), { status: 0, skipped: true });
});

test('지금 main 끝의 빌드는 배포한다', () => {
  assert.deepEqual(runStep({ headSha: NEW, eventSha: NEW }, NEW), { status: 0, skipped: false });
});

test('main 끝 조회가 실패하면 단계가 실패해 배포로 넘어가지 않는다', () => {
  const r = runStep({ headSha: NEW, eventSha: NEW }, null);
  assert.notEqual(r.status, 0);
  assert.equal(r.skipped, false);
});
