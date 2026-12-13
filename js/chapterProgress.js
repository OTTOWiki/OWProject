/** 当前章节的静态 Letter 进度；只在进章时计算，不读取 DOM 或修改对局。 */
export function letterProgressFor(chapters, chapterIndex) {
  const current = chapters[chapterIndex];
  if (!current || current.kind !== 'boss') return { idx: 0, total: 0, remain: 0 };
  const stageKey = String(current.stageKey);
  let idx = 0;
  let total = 0;
  for (let i = 0; i < chapters.length; i++) {
    const chapter = chapters[i];
    if (chapter.kind !== 'boss' || String(chapter.stageKey) !== stageKey) continue;
    total++;
    if (i <= chapterIndex) idx++;
  }
  return { idx, total, remain: total - idx + 1 };
}
