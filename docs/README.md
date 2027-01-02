# docs — 项目文档索引（非运行时）

> 本目录不参与构建、不被 `js/` 引用。文档只陈述当前状态与可执行契约；历史方案与一次性报告只放 `docs/archive/`。
> 权威顺序：**可运行代码 > 本目录现行契约 > 根目录索引（`AGENTS.md`）与流程（`CONTRIBUTING.md`）> `archive/`（历史）**。
> **信息红线**：现行文档不得引用仓库外资源（只存在于原提交者机器、未随仓库提交的路径/工具/证据/参考图，clone 后不存在），也不得写原提交者机器专属的环境限制；确需登记时只写在 [`local-environment.md`](./local-environment.md)（⚠️ 未入库）或 `archive/` 标 ⚠️ 的证据文档，并注明「clone 后不存在，需要时按脚本重建」。仓库内 URL/学术引用不受此限。

## 文档边界

| 位置 | 只放什么 | 不放什么 |
|------|----------|----------|
| [`README.md`](../README.md) | 项目简介、运行、文档入口、授权与素材 | 玩法/界面细节、目录树、测试/CI |
| [`CONTRIBUTING.md`](../CONTRIBUTING.md) | 分支/PR/CI 门禁、提交与发版流程、Review 要求 | 架构/玩法/数值细节 |
| [`AGENTS.md`](../AGENTS.md) | 通用基线、条件路由、变更验证映射、文档红线 | 领域细节（指向本目录） |
| `docs/`（本目录） | 现行架构/玩法/测试/视觉/背景契约、仓库外引用登记 | 已收尾方案与历史报告（移 `archive/`） |
| [`archive/`](./archive/) | 已完成 / 被接替 / 一次性报告与决策证据（仓库外信息须标 ⚠️ 并注明 clone 后不存在） | 任何现行规格 |
| `.scratch/` | 已入库的分析工具与已提取数据（非运行时）；其余生成物未入库（clone 后不存在，运行脚本重建） | 产品素材、原作素材、现行规格 |
| [`assets/NOTICE.md`](../assets/NOTICE.md) | 素材来源与授权 | 玩法 / 架构说明 |

## 现行文档

| 文档 | 内容 |
|------|------|
| [`architecture.md`](./architecture.md) | 坐标硬约束、目录与模块职责、状态与模式、章节流、存档、版本与发版 |
| [`gameplay.md`](./gameplay.md) | 核心机制、自机/难度、弹种、操作与输入契约 |
| [`testing.md`](./testing.md) | 运行、Debug、测试矩阵、E2E/CI、手测与文档漂移复核 |
| [`ui-visual.md`](./ui-visual.md) | UI 视觉基线、截图验收流程、素材/音频规则、玩家可见文案 |
| [`level-backgrounds.md`](./level-backgrounds.md) | 版面背景系统（3D 唯一舞台、印刷分级、预载与失败策略）、分面 brief、素材规范与[节拍采样](../tools/bg3d-capture/README.md) |
| [`local-environment.md`](./local-environment.md) | ⚠️ 原提交者机器专属信息与仓库外引用登记（未入库、clone 后不存在；非规格） |

## 进行中的方案（非契约）

| 文档 | 内容 |
|------|------|
| [`level-art-plan.md`](./level-art-plan.md) | 关卡美术（版面 3D 舞台、绘卷、外围底材、调色、转场）改进计划与验收口径（现行实现见 [`level-backgrounds.md`](./level-backgrounds.md)） |
| [`danmaku-rhythm-plan.md`](./danmaku-rhythm-plan.md) | 弹幕节奏（单敌、波次、段落、难度）改进方向与验收口径（现行机制见 [`gameplay.md`](./gameplay.md)） |
| [`content-variety-plan.md`](./content-variety-plan.md) | 内容种类（弹种、怪种）的维度、复用与验收方向（现行机制见 [`gameplay.md`](./gameplay.md)） |
| [`boss-fight-plan.md`](./boss-fight-plan.md) | Boss 战结构（输出曲线、游走、HP/限时）方向与验收问题（现行机制见 [`gameplay.md`](./gameplay.md)） |
| [`score-system-plan.md`](./score-system-plan.md) | 得分系统（来源 vs 倍率、资源联动、奖励曲线）方向与验收问题（现行机制见 [`gameplay.md`](./gameplay.md)） |
| [`story-plan.md`](./story-plan.md) | 剧情文本量与编排（触发点、场景演出、角色变体）方向与验收问题（现行实现见 [`dialogue.js`](../js/dialogue.js)） |

## 归档（非现行）

[`archive/`](./archive/) 保留已完成或被接替的方案、报告与证据，仅用于追溯决策：`refactor-queue.md`（已完成的改造队列与进度日志）、`background-rebuild-plan.md`、`loading-petals-plan.md`、`items-score-progress-plan.md`、`stage-content-plan.md`、`stage-difficulty-model.md`、`content-volume-outlook.md`、`th20-reference-report.md` / `th20-handling-plan.md`、`perf-optimization.md`、`ui-hud-redesign/`、`evidence/`。归档文档只改状态/链接，不改写历史结论。

- [改进方向计划静态统计快照（2026-12-13）](./archive/evidence/plans-baseline-2026-12-13.md)：`7509c4a` 快照的六份进行中方案定量统计。
- [main 质量整改计划与验收](./archive/quality-remediation.md)：对应 `d2b0e36` 的 37 组发现、集成取舍与验收边界。
- [main 全仓代码质量与项目规范审查（2026-12-13）](./archive/quality-audit-2026-12-13.md)：`d2b0e36` 快照的审查结论与验收条件。
- [全仓质量审计（2026-11-28）](./archive/quality-audit-2026-11-28.md)：已作废，仅留存历史证据。

## 维护规则

1. 文档只写当前事实与可执行契约；禁历史叙述、变更过程、Agent 修改痕迹。
2. 新增文档只在现有文档无法高内聚容纳时创建；一个主题只放一处，其他文档用链接引用。
3. 每份现行文档在标题下一行写状态（如 `> 状态：现行架构契约（随代码更新）`）；索引页除外。
4. 进行中的方案/报告暂放 `docs/` 根，首行写状态、日期与和代码的关系；收尾或被接替后移入 `archive/`，同步本索引与所有引用链接。
5. 已完成任务的现行行为落到对应领域文档（或代码注释），不要留在方案文档里当规格。
6. 代码与文档冲突以代码为准，并在本次改动内同步文档。
7. 非归档文档（含进行中方案）不复写 `js/config.js` 现值、易变静态代码计数或 `#L` 源码行号；定量现状快照放入绑定 commit SHA 的 `docs/archive/evidence/`，或由可重跑脚本产出。
