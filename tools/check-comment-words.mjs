/**
 * 代码注释禁用词检查：JS/MJS 用 ESLint 解析器取注释（避开字符串与模板），
 * CSS/HTML 只扫描各自语法的注释；文档、玩家可见文案与普通字符串不在范围内。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';

export const BANNED_WORDS = ['用户', '实测', '反馈'];

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const dirs = ['js', 'test', 'tools', 'functions', 'css'];
const extensions = new Set(['.js', '.mjs', '.css', '.html']);

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (extensions.has(extname(name))) out.push(p);
  }
  return out;
}

function targetFiles() {
  const files = [];
  for (const dir of dirs) {
    try {
      walk(join(root, dir), files);
    } catch {
      /* skip missing */
    }
  }
  for (const name of readdirSync(root)) {
    if (!extensions.has(extname(name))) continue;
    const p = join(root, name);
    if (statSync(p).isFile()) files.push(p);
  }
  return files.sort();
}

function patternComments(src, re) {
  return [...src.matchAll(re)].map((m) => {
    const line = src.slice(0, m.index).split('\n').length;
    return { line, text: m[0] };
  });
}

const linter = new Linter();

function jsComments(src) {
  const comments = [];
  const rule = {
    create(context) {
      return {
        Program() {
          for (const comment of context.sourceCode.getAllComments()) {
            comments.push({ line: comment.loc.start.line, text: comment.value });
          }
        },
      };
    },
  };
  linter.verify(src, {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    plugins: { collect: { rules: { comments: rule } } },
    rules: { 'collect/comments': 'error' },
  });
  return comments;
}

/** 返回 [{ line, word }]，line 为禁用词所在行。 */
export function findBannedComments(src, ext) {
  let comments;
  if (ext === '.js' || ext === '.mjs') comments = jsComments(src);
  else if (ext === '.css') comments = patternComments(src, /\/\*[\s\S]*?\*\//g);
  else if (ext === '.html') comments = patternComments(src, /<!--[\s\S]*?-->/g);
  else return [];

  const hits = [];
  for (const comment of comments) {
    for (const word of BANNED_WORDS) {
      const idx = comment.text.indexOf(word);
      if (idx === -1) continue;
      const line = comment.line + comment.text.slice(0, idx).split('\n').length - 1;
      hits.push({ line, word });
    }
  }
  return hits;
}

function main() {
  const files = targetFiles();
  const rel = (file) => relative(root, file).replace(/\\/g, '/');
  const failures = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const hit of findBannedComments(src, extname(file))) {
      failures.push(`${rel(file)}:${hit.line}  禁用词「${hit.word}」`);
    }
  }
  if (failures.length) {
    for (const failure of failures) console.error(`COMMENT FAIL  ${failure}`);
    console.error(`\nComment check: ${failures.length} failure(s) across ${files.length} file(s)`);
    process.exit(1);
  }
  console.log(`Comment check: OK ${files.length} files`);
}

const invocation = process.argv[1];
if (invocation && resolve(invocation) === fileURLToPath(import.meta.url)) main();
