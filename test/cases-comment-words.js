/**
 * 代码注释检查器回归（CLI 工具，浏览器页不加载）。
 */
import { test, assertEqual } from './assert.js';

const isBrowser = typeof document !== 'undefined' && typeof window !== 'undefined';

if (!isBrowser) {
  test('comment-words：JS 只查注释，跳过字符串、模板文本与正则，支持模板插值内注释', async () => {
    const { findBannedComments } = await import('../tools/check-comment-words.mjs');
    const src = [
      "const a = '用户要求';",
      'const b = "旧版";',
      'const c = `// 试玩反馈`;',
      'const d = /\\/\\/ 实测/;',
      'const e = `x=${(/* 改前 */ 1)} ${2}`;',
      '// 用户要求',
      '/* 实测 */',
      '// PR-stats',
      'const ratio = a / b; // 用户调整',
    ].join('\n');
    const hits = findBannedComments(src, '.js');
    assertEqual(
      hits.map((h) => `${h.line}:${h.rule}`).join(','),
      '5:改前,6:用户要求,7:实测,8:PR-编号,9:用户调整',
      '只报注释中的会话/历史词',
    );
  });

  test('comment-words：保留正当领域与 Web API 术语，不误杀用户手势与打击反馈', async () => {
    const { findBannedComments } = await import('../tools/check-comment-words.mjs');
    const src = [
      '// 打击反馈纯视觉，不影响判定/回放。',
      '/** 米弹常态固定黑白外观；擦弹态仍用紫光反馈 */',
      '/** 首个用户手势后重试未开播曲目 */',
      '// 用户手势：resume AudioContext',
    ].join('\n');
    assertEqual(findBannedComments(src, '.js').length, 0, '正当工程术语不应命中');
  });

  test('comment-words：装饰性横幅只拦代码/脚本，CSS/HTML 仍查禁用短语', async () => {
    const { findBannedComments } = await import('../tools/check-comment-words.mjs');
    assertEqual(
      findBannedComments('/* ========== 合成 ========== */', '.js').map((h) => `${h.line}:${h.rule}`).join(','),
      '1:装饰性横幅',
      '同一行多个横幅符号只报一次',
    );
    assertEqual(
      findBannedComments('/* ===== 节标题 ===== */\n/* 用户要求 */', '.css').map((h) => `${h.line}:${h.rule}`).join(','),
      '2:用户要求',
      'CSS 不拦节标题横幅，但拦禁用短语',
    );
    assertEqual(
      findBannedComments('<p>用户反馈</p>\n<!-- 用户反馈 -->', '.html').map((h) => `${h.line}:${h.rule}`).join(','),
      '2:用户反馈',
      'HTML 文本不报，注释要报',
    );
  });

  test('comment-words：Python 与 Shell 跳过字符串和 shebang，检测注释与横幅', async () => {
    const { findBannedComments } = await import('../tools/check-comment-words.mjs');
    const py = [
      '#!/usr/bin/env python3',
      '"""# 实测 docstring 不报"""',
      "color = '#66e882'",
      "msg = '# 旧版'",
      '# ----- 分区 -----',
      '# 实测数值',
    ].join('\n');
    assertEqual(
      findBannedComments(py, '.py').map((h) => `${h.line}:${h.rule}`).join(','),
      '5:装饰性横幅,6:实测',
      'Python 只报真实注释',
    );

    const sh = [
      '#!/usr/bin/env bash',
      'echo "# 实测"',
      "echo '# 旧版'",
      'val=${#arr[@]}',
      '# ====== 头部 ======',
      'echo ok # 改前',
    ].join('\n');
    assertEqual(
      findBannedComments(sh, '.sh').map((h) => `${h.line}:${h.rule}`).join(','),
      '5:装饰性横幅,6:改前',
      'Shell 只报真实注释',
    );
  });
}
