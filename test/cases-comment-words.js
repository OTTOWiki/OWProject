/**
 * 注释禁用词检查器回归（CLI 工具，浏览器页不加载）。
 */
import { test, assertEqual } from './assert.js';

const isBrowser = typeof document !== 'undefined' && typeof window !== 'undefined';

if (!isBrowser) {
  test('comment-words：JS 只查注释，跳过字符串与模板', async () => {
    const { BANNED_WORDS, findBannedComments } = await import('../tools/check-comment-words.mjs');
    const [userWord, measuredWord, feedbackWord] = BANNED_WORDS;
    const linesOf = (src, ext, word) => findBannedComments(src, ext)
      .filter((hit) => hit.word === word).map((hit) => hit.line).join(',');

    const src = [
      `const a = '${userWord}';`,
      `const b = \`// ${feedbackWord}\`;`,
      `const c = /\\/\\/ ${measuredWord}/;`,
      `// ${userWord}`,
      `/* ${measuredWord} */`,
    ].join('\n');
    assertEqual(linesOf(src, '.js', userWord), '4', '字符串里的禁用词不算，行注释要报');
    assertEqual(linesOf(src, '.js', measuredWord), '5', '正则与块注释只报注释');
    assertEqual(linesOf(src, '.js', feedbackWord), '', '模板字符串不报');
  });

  test('comment-words：CSS/HTML 只扫描注释', async () => {
    const { BANNED_WORDS, findBannedComments } = await import('../tools/check-comment-words.mjs');
    const [word] = BANNED_WORDS;
    assertEqual(
      findBannedComments(`a::before { content: '${word}'; }\n/* ${word} */`, '.css').map((hit) => hit.line).join(','),
      '2',
      'CSS 字符串不报，注释要报',
    );
    assertEqual(
      findBannedComments(`<p>${word}</p>\n<!-- ${word} -->`, '.html').map((hit) => hit.line).join(','),
      '2',
      'HTML 文本不报，注释要报',
    );
  });
}
