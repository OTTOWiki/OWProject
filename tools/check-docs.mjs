/**
 * 文档结构检查（零依赖）：校验相对链接存在性、非归档文档禁止 #L 行号锚点、
 * 非 local-environment / 非 archive 文档禁止仓库外机器路径与设备专属用词。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const DOC_DIRS = ['docs', 'tools', 'assets'];
const EXTRA_DOCS = [
  '.scratch/README.md',
  // .scratch/th20-ref/stage_background/* 为上游只读副本，其外部路径边界在 .scratch/th20-ref/README.md 声明。
  '.scratch/th20-ref/README.md',
];

const LINK_RE = /!?\[[^\]]*\]\(([^)]+)\)/g;
const LINE_ANCHOR_RE = /^L\d+(?:-L?\d+)?$/;
const ABS_PATH_RE = /[A-Za-z]:\\|\/data\/user\/|\/Users\/|\/home\/|~\/Touhou20/;
const LOCAL_WORD_RE = /(?<!成)本机(?!制)|实机/;
const FENCE_RE = /^\s*(`{3,}|~{3,})/;

function walkMarkdown(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walkMarkdown(p, out);
    else if (name.endsWith('.md')) out.push(p);
  }
  return out;
}

function targetDocFiles(baseDir = root) {
  const files = [];
  for (const name of readdirSync(baseDir)) {
    if (!name.endsWith('.md')) continue;
    const p = join(baseDir, name);
    if (statSync(p).isFile()) files.push(p);
  }
  for (const dir of DOC_DIRS) {
    try {
      walkMarkdown(join(baseDir, dir), files);
    } catch {
      /* skip missing */
    }
  }
  for (const relPath of EXTRA_DOCS) {
    const p = join(baseDir, relPath);
    if (existsSync(p) && statSync(p).isFile()) files.push(p);
  }
  return files.sort();
}

function parseLinkHref(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('<')) {
    const end = trimmed.indexOf('>');
    return end === -1 ? trimmed : trimmed.slice(1, end).trim();
  }
  return trimmed.split(/\s+/)[0];
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** 返回 [{ line, rule, detail }]，line 为命中所在行（1-indexed）。 */
export function checkDocSource(src, relPath, { exists }) {
  const normRel = relPath.replace(/\\/g, '/');
  const isArchive = normRel.startsWith('docs/archive/');
  const isLocalEnv = normRel === 'docs/local-environment.md';
  const baseDir = posix.dirname(normRel);
  const lines = src.split('\n');
  const hits = [];
  let fenceChar = '';
  let fenceLen = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNo = i + 1;
    const fenceMatch = FENCE_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fenceChar) {
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        fenceChar = '';
        fenceLen = 0;
      }
      continue;
    }

    if (!fenceChar) {
      LINK_RE.lastIndex = 0;
      let match;
      while ((match = LINK_RE.exec(line)) !== null) {
        const href = parseLinkHref(match[1]);
        if (!href || /^(?:https?:\/\/|mailto:|#)/i.test(href)) continue;
        const hashIdx = href.indexOf('#');
        const rawTarget = hashIdx === -1 ? href : href.slice(0, hashIdx);
        const fragment = hashIdx === -1 ? '' : href.slice(hashIdx + 1);

        if (!isArchive && LINE_ANCHOR_RE.test(fragment)) {
          hits.push({ line: lineNo, rule: 'line-anchor', detail: `非归档文档禁止源码行号锚点：${href}` });
        }

        if (!rawTarget) continue;
        if (isArchive && !rawTarget.endsWith('.md')) continue;

        const decodedTarget = safeDecode(rawTarget);
        const resolved = posix.normalize(
          baseDir === '.' ? decodedTarget : posix.join(baseDir, decodedTarget),
        );
        if (!exists(resolved)) {
          hits.push({ line: lineNo, rule: 'dead-link', detail: `相对链接不存在：${href} -> ${resolved}` });
        }
      }
    }

    if (!isArchive && !isLocalEnv) {
      const absMatch = ABS_PATH_RE.exec(line);
      if (absMatch) {
        hits.push({ line: lineNo, rule: 'external-path', detail: `禁止仓库外机器路径：${absMatch[0]}` });
      }
      const localMatch = LOCAL_WORD_RE.exec(line);
      if (localMatch) {
        hits.push({ line: lineNo, rule: 'local-word', detail: `禁止设备专属用词：${localMatch[0]}` });
      }
    }
  }
  return hits;
}

export function runDocCheck(baseDir = root) {
  const files = targetDocFiles(baseDir);
  const rel = (file) => relative(baseDir, file).replace(/\\/g, '/');
  const exists = (relTarget) => existsSync(resolve(baseDir, relTarget));
  const failures = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    const relPath = rel(file);
    for (const hit of checkDocSource(src, relPath, { exists })) {
      failures.push({ file: relPath, ...hit });
    }
  }
  return { files, failures };
}

function main() {
  const { files, failures } = runDocCheck();
  if (failures.length) {
    for (const failure of failures) {
      console.error(`DOC FAIL  ${failure.file}:${failure.line}  [${failure.rule}] ${failure.detail}`);
    }
    console.error(`\nDoc check: ${failures.length} failure(s) across ${files.length} file(s)`);
    process.exit(1);
  }
  console.log(`Doc check: OK ${files.length} files`);
}

const invocation = process.argv[1];
if (invocation && resolve(invocation) === fileURLToPath(import.meta.url)) main();
