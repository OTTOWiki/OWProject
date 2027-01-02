/**
 * 文档结构检查器回归（CLI 工具，浏览器页不加载）。
 */
import { test, assertEqual } from './assert.js';

const isBrowser = typeof document !== 'undefined' && typeof window !== 'undefined';

if (!isBrowser) {
  test('docs-lint：死链与 #L 行号锚点规则按目录生效', async () => {
    const { checkDocSource } = await import('../tools/check-docs.mjs');
    const existing = new Set(['docs/ok.md', 'js/config.js']);
    const exists = (p) => existing.has(p);

    const normalSrc = [
      '[ok](./ok.md)',
      '[line](../js/config.js#L12)',
      '[range](../js/config.js#L12-L20)',
      '[dead](./missing.md)',
      '[deadCode](../js/gone.js)',
      '```md',
      '[ignored](./missing-in-fence.md#L1)',
      '```',
    ].join('\n');
    assertEqual(
      checkDocSource(normalSrc, 'docs/plan.md', { exists }).map((h) => `${h.line}:${h.rule}`).join(','),
      '2:line-anchor,3:line-anchor,4:dead-link,5:dead-link',
      '非归档文档检查所有相对链接与 #L 行号，跳过代码块',
    );

    const archiveSrc = [
      '[oldCode](../../js/deleted.js#L5-L9)',
      '[missingMd](./missing.md)',
      '[ok](../ok.md)',
    ].join('\n');
    assertEqual(
      checkDocSource(archiveSrc, 'docs/archive/report.md', { exists }).map((h) => `${h.line}:${h.rule}`).join(','),
      '2:dead-link',
      '归档文档允许旧代码 #L 与已删代码链接，但仍检查 .md 死链',
    );
  });

  test('docs-lint：仓库外机器路径与设备专属用词豁免边界', async () => {
    const { checkDocSource } = await import('../tools/check-docs.mjs');
    const exists = () => true;
    const src = [
      '成本机制不会误报。',
      '路径 D:\\cmake\\bin\\cmake.exe',
      '路径 /data/user/0/app',
      '路径 ~/Touhou20/src',
      '需要本机运行。',
      '已在实机通过。',
    ].join('\n');
    assertEqual(
      checkDocSource(src, 'docs/guide.md', { exists }).map((h) => `${h.line}:${h.rule}`).join(','),
      '2:external-path,3:external-path,4:external-path,5:local-word,6:local-word',
      '普通文档拦截机器路径与设备专属词，不误报成本机制',
    );
    assertEqual(
      checkDocSource(src, 'docs/local-environment.md', { exists }).length,
      0,
      'local-environment.md 豁免机器路径与设备词检查',
    );
    assertEqual(
      checkDocSource(src, 'docs/archive/old.md', { exists }).length,
      0,
      'archive/ 豁免机器路径与设备词检查',
    );
  });

  test('docs-lint：仓库现行文档无结构违规', async () => {
    const { runDocCheck } = await import('../tools/check-docs.mjs');
    const { failures } = runDocCheck();
    assertEqual(
      failures.length,
      0,
      failures.map((f) => `${f.file}:${f.line} [${f.rule}] ${f.detail}`).join('\n'),
    );
  });
}
