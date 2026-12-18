/** 仅 CLI。Git 操作全部在空临时仓库进行，不创建提交，不继承父进程的索引。 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, assertEqual, test } from './assert.js';

const root = fileURLToPath(new URL('../', import.meta.url));

function fixture(run) {
  const dir = mkdtempSync(join(tmpdir(), 'OW tools '));
  try {
    const env = { ...process.env };
    for (const name of Object.keys(env)) {
      if (/^GIT_/i.test(name)) delete env[name];
    }
    env.GIT_CONFIG_GLOBAL = join(dir, 'empty-config');
    const invoke = (cmd, args, status = 0) => {
      const r = spawnSync(cmd, args, { cwd: dir, env, encoding: 'utf8' });
      if (r.error) throw r.error;
      assertEqual(r.status, status, `${cmd} ${args.join(' ')}: ${r.stderr}`);
      return r;
    };
    run(dir, invoke);
  } finally {
    // Windows 上 Git 的子进程退出时，目录句柄可能稍晚才释放。
    rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }
}

function withVersionIndex(run) {
  fixture((dir, invoke) => {
    const git = (...args) => invoke('git', args).stdout;
    git('init', '--quiet');
    git('config', 'core.hooksPath', '.githooks');
    git('config', 'core.autocrlf', 'false');
    for (const name of ['.githooks', 'js', 'tools']) mkdirSync(join(dir, name));
    const hook = '.githooks/pre-commit';
    const bump = 'tools/bump-build-version.mjs';
    copyFileSync(join(root, hook), join(dir, hook));
    chmodSync(join(dir, hook), 0o755);
    copyFileSync(join(root, bump), join(dir, bump));
    const path = join(dir, 'js/version.js');
    const staged = 'export const VERSION = 7;\nexport const VERSION_NAME = "fixture";\n';
    const working = staged + '// not staged\n';
    writeFileSync(path, staged);
    git('add', 'js/version.js');
    writeFileSync(path, working);
    run({ dir, path, git, staged, working, hook: (status = 0) => invoke('git', ['hook', 'run', 'pre-commit'], status) });
  });
}

test('pre-commit：部分暂存拒绝，工作区与索引分别保留原内容', () => {
  withVersionIndex(({ path, git, staged, working, hook }) => {
    const refusal = hook(1);
    assert(refusal.stderr.includes('unstaged'), refusal.stderr);
    assertEqual(readFileSync(path, 'utf8'), working);
    assertEqual(git('show', ':js/version.js'), staged);
  });
});

for (const name of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']) {
  test(`pre-commit：${name} 跳过版本改写和暂存`, () => {
    withVersionIndex(({ dir, path, git, staged, working, hook }) => {
      const marker = join(dir, '.git', name);
      if (name.startsWith('rebase-')) mkdirSync(marker);
      else writeFileSync(marker, '');
      hook();
      assertEqual(readFileSync(path, 'utf8'), working);
      assertEqual(git('show', ':js/version.js'), staged);
    });
  });
}

test('pre-commit：完整暂存后只升一次，索引与工作区一致', () => {
  withVersionIndex(({ path, git, working, hook }) => {
    git('add', 'js/version.js');
    hook();
    const bumped = working.replace('= 7;', '= 8;');
    assertEqual(readFileSync(path, 'utf8'), bumped);
    assertEqual(git('show', ':js/version.js'), bumped);
  });
});

test('pre-commit：lint 失败拒绝提交且不升版本', () => {
  withVersionIndex(({ dir, path, git, working, hook }) => {
    mkdirSync(join(dir, 'node_modules/eslint/bin'), { recursive: true });
    writeFileSync(join(dir, 'node_modules/eslint/bin/eslint.js'), 'process.exit(1);\n');
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { lint: 'node -e "process.exit(1)"' } }));
    git('add', 'js/version.js');
    const refusal = hook(1);
    assert(refusal.stderr.includes('lint failed'), refusal.stderr);
    assertEqual(readFileSync(path, 'utf8'), working);
    assertEqual(git('show', ':js/version.js'), working);
  });
});

test('face-capture：空格路径直接运行未匹配面输出空数组，导入无输出', () => {
  fixture((dir, invoke) => {
    for (const name of ['js', 'test']) symlinkSync(join(root, name), join(dir, name), 'junction');
    mkdirSync(join(dir, '.scratch'));
    const file = '.scratch/face-capture.mjs';
    copyFileSync(join(root, file), join(dir, file));
    assertEqual(invoke('node', [file, '__no_stage__']).stdout.trim(), '[]');
    const imported = invoke('node', ['--input-type=module', '-e', 'await import(process.argv[2])',
      'importer', `./${file}`, '__no_stage__']);
    assertEqual(imported.stdout, '');
  });
});
