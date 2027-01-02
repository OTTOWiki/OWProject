/**
 * 代码注释检查：零依赖词法扫描 JS/MJS/PY/SH 注释及 CSS/HTML 注释。
 * 只拦截会话/历史痕迹与装饰性分区横幅；字符串、模板文本、正则与 docstring 不在范围内。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BANNED_PATTERNS = [
  { label: '用户要求', re: /用户要求/g },
  { label: '用户调整', re: /用户调整/g },
  { label: '用户反馈', re: /用户反馈/g },
  { label: '用户回报', re: /用户回报/g },
  { label: '试玩反馈', re: /试玩反馈/g },
  { label: '按反馈', re: /按反馈/g },
  { label: '实测', re: /实测/g },
  { label: '旧版', re: /旧版/g },
  { label: '改前', re: /改前/g },
  { label: 'PR-编号', re: /PR-[A-Za-z0-9]+/g },
];

export const BANNER_RE = /(?:={5,}|-{5,}|─{5,})/;
const BANNER_EXTENSIONS = new Set(['.js', '.mjs', '.py', '.sh']);

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'case', 'throw', 'in', 'instanceof', 'of', 'typeof',
  'void', 'delete', 'await', 'yield', 'new', 'else', 'do',
]);

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const dirs = ['js', 'test', 'tools', 'functions', 'css'];
const extensions = new Set(['.js', '.mjs', '.css', '.html', '.py', '.sh']);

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

function targetFiles(baseDir = root) {
  const files = [];
  for (const dir of dirs) {
    try {
      walk(join(baseDir, dir), files);
    } catch {
      /* skip missing */
    }
  }
  for (const name of readdirSync(baseDir)) {
    if (!extensions.has(extname(name))) continue;
    const p = join(baseDir, name);
    if (statSync(p).isFile()) files.push(p);
  }
  return files.sort();
}

function patternComments(src, re) {
  return [...src.matchAll(re)].map((m) => ({
    line: src.slice(0, m.index).split('\n').length,
    text: m[0],
  }));
}

function isIdentStart(ch) {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch) {
  return /[A-Za-z0-9_$]/.test(ch);
}

function jsComments(src) {
  const comments = [];
  const templateBraceStack = [];
  let i = 0;
  let line = 1;
  let expectRegex = true;
  let prevWasDot = false;
  const n = src.length;

  const scanTemplate = () => {
    while (i < n) {
      const ch = src[i];
      if (ch === '\\') {
        if (src[i + 1] === '\n') line++;
        i += 2;
        continue;
      }
      if (ch === '`') {
        i++;
        expectRegex = false;
        prevWasDot = false;
        return;
      }
      if (ch === '$' && src[i + 1] === '{') {
        i += 2;
        templateBraceStack.push(0);
        expectRegex = true;
        prevWasDot = false;
        return;
      }
      if (ch === '\n') line++;
      i++;
    }
  };

  while (i < n) {
    const ch = src[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '/' && src[i + 1] === '/') {
      const startLine = line;
      let j = i + 2;
      while (j < n && src[j] !== '\n') j++;
      comments.push({ line: startLine, text: src.slice(i + 2, j) });
      i = j;
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const startLine = line;
      let j = i + 2;
      while (j < n && !(src[j] === '*' && src[j + 1] === '/')) {
        if (src[j] === '\n') line++;
        j++;
      }
      comments.push({ line: startLine, text: src.slice(i + 2, j) });
      i = j + 2;
      continue;
    }
    if (ch === '\'' || ch === '"') {
      const quote = ch;
      i++;
      while (i < n && src[i] !== quote) {
        if (src[i] === '\\') {
          if (src[i + 1] === '\n') line++;
          i += 2;
          continue;
        }
        if (src[i] === '\n') line++;
        i++;
      }
      i++;
      expectRegex = false;
      prevWasDot = false;
      continue;
    }
    if (ch === '`') {
      i++;
      scanTemplate();
      continue;
    }
    if (ch === '/') {
      if (expectRegex) {
        i++;
        let inClass = false;
        while (i < n) {
          const rc = src[i];
          if (rc === '\\') {
            if (src[i + 1] === '\n') line++;
            i += 2;
            continue;
          }
          if (rc === '[') {
            inClass = true;
          } else if (rc === ']') {
            inClass = false;
          } else if (rc === '/' && !inClass) {
            i++;
            break;
          } else if (rc === '\n') {
            line++;
            break;
          }
          i++;
        }
        while (i < n && /[A-Za-z]/.test(src[i])) i++;
        expectRegex = false;
        prevWasDot = false;
        continue;
      }
      i += src[i + 1] === '=' ? 2 : 1;
      expectRegex = true;
      prevWasDot = false;
      continue;
    }
    if (ch === '{') {
      if (templateBraceStack.length) {
        templateBraceStack[templateBraceStack.length - 1]++;
      }
      i++;
      expectRegex = true;
      prevWasDot = false;
      continue;
    }
    if (ch === '}') {
      if (templateBraceStack.length) {
        const top = templateBraceStack[templateBraceStack.length - 1];
        if (top === 0) {
          templateBraceStack.pop();
          i++;
          scanTemplate();
          continue;
        }
        templateBraceStack[templateBraceStack.length - 1]--;
      }
      i++;
      expectRegex = false;
      prevWasDot = false;
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdentPart(src[j])) j++;
      const word = src.slice(i, j);
      expectRegex = !prevWasDot && REGEX_PRECEDING_KEYWORDS.has(word);
      prevWasDot = false;
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[0-9A-Za-z._]/.test(src[j])) j++;
      expectRegex = false;
      prevWasDot = false;
      i = j;
      continue;
    }
    prevWasDot = ch === '.';
    expectRegex = /[([{}:;,=?!&|^~+\-*%<>]/.test(ch);
    i++;
  }
  return comments;
}

function pyComments(src) {
  const comments = [];
  let i = 0;
  let line = 1;
  const n = src.length;

  while (i < n) {
    const ch = src[i];
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (ch === '\'' || ch === '"') {
      const triple = src[i + 1] === ch && src[i + 2] === ch;
      const quote = triple ? ch.repeat(3) : ch;
      i += quote.length;
      while (i < n) {
        if (src[i] === '\\') {
          if (src[i + 1] === '\n') line++;
          i += 2;
          continue;
        }
        if (triple ? src.startsWith(quote, i) : src[i] === ch) {
          i += quote.length;
          break;
        }
        if (src[i] === '\n') line++;
        i++;
      }
      continue;
    }
    if (ch === '#') {
      const startLine = line;
      let j = i + 1;
      while (j < n && src[j] !== '\n') j++;
      const text = src.slice(i + 1, j);
      if (!(startLine === 1 && src[i + 1] === '!')) {
        comments.push({ line: startLine, text });
      }
      i = j;
      continue;
    }
    i++;
  }
  return comments;
}

function shComments(src) {
  const comments = [];
  let i = 0;
  let line = 1;
  let atWordStart = true;
  const n = src.length;

  while (i < n) {
    const ch = src[i];
    if (ch === '\n') {
      line++;
      atWordStart = true;
      i++;
      continue;
    }
    if (ch === '\\') {
      if (src[i + 1] === '\n') line++;
      i += 2;
      atWordStart = false;
      continue;
    }
    if (ch === '\'') {
      i++;
      while (i < n && src[i] !== '\'') {
        if (src[i] === '\n') line++;
        i++;
      }
      i++;
      atWordStart = false;
      continue;
    }
    if (ch === '"') {
      i++;
      while (i < n && src[i] !== '"') {
        if (src[i] === '\\') {
          if (src[i + 1] === '\n') line++;
          i += 2;
          continue;
        }
        if (src[i] === '\n') line++;
        i++;
      }
      i++;
      atWordStart = false;
      continue;
    }
    if (ch === '#' && atWordStart) {
      const startLine = line;
      let j = i + 1;
      while (j < n && src[j] !== '\n') j++;
      const text = src.slice(i + 1, j);
      if (!(startLine === 1 && src[i + 1] === '!')) {
        comments.push({ line: startLine, text });
      }
      i = j;
      continue;
    }
    atWordStart = /[\s;&|()]/.test(ch);
    i++;
  }
  return comments;
}

/** 返回 [{ line, rule, detail }]，line 为命中所在行（1-indexed）。 */
export function findBannedComments(src, ext) {
  let comments;
  if (ext === '.js' || ext === '.mjs') comments = jsComments(src);
  else if (ext === '.py') comments = pyComments(src);
  else if (ext === '.sh') comments = shComments(src);
  else if (ext === '.css') comments = patternComments(src, /\/\*[\s\S]*?\*\//g);
  else if (ext === '.html') comments = patternComments(src, /<!--[\s\S]*?-->/g);
  else return [];

  const hits = [];
  const checkBanner = BANNER_EXTENSIONS.has(ext);
  const bannerLines = new Set();

  for (const comment of comments) {
    for (const { label, re } of BANNED_PATTERNS) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(comment.text)) !== null) {
        const line = comment.line + comment.text.slice(0, match.index).split('\n').length - 1;
        hits.push({ line, rule: label, detail: `禁用词「${match[0]}」` });
      }
    }
    if (checkBanner) {
      const parts = comment.text.split('\n');
      for (let offset = 0; offset < parts.length; offset++) {
        const line = comment.line + offset;
        if (bannerLines.has(line)) continue;
        if (BANNER_RE.test(parts[offset])) {
          bannerLines.add(line);
          hits.push({ line, rule: '装饰性横幅', detail: '装饰性分区横幅' });
        }
      }
    }
  }
  return hits;
}

export function runCommentCheck(baseDir = root) {
  const files = targetFiles(baseDir);
  const rel = (file) => relative(baseDir, file).replace(/\\/g, '/');
  const failures = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    for (const hit of findBannedComments(src, extname(file))) {
      failures.push({ file: rel(file), ...hit });
    }
  }
  return { files, failures };
}

function main() {
  const { files, failures } = runCommentCheck();
  if (failures.length) {
    for (const failure of failures) {
      console.error(`COMMENT FAIL  ${failure.file}:${failure.line}  ${failure.detail}`);
    }
    console.error('\n提示：命中会话/历史词且注释包含有效 why 时，请改写措辞保留 why，不要为过检直接删除 why。');
    console.error(`Comment check: ${failures.length} failure(s) across ${files.length} file(s)`);
    process.exit(1);
  }
  console.log(`Comment check: OK ${files.length} files`);
}

const invocation = process.argv[1];
if (invocation && resolve(invocation) === fileURLToPath(import.meta.url)) main();
