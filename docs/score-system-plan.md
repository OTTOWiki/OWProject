# 得分系统设计方向（来源 / 倍率 / 资源）

> 状态：进行中的方案（非现行规格）；2026-12-13。现行实现见 [gameplay.md](./gameplay.md)；本文只给方向与验收，不写具体公式或数值设计。
> 前提：允许激进机制修改——可替换现有机制（火力/得分/阶段/节奏/种类），不局限于调参；必须保留纯前端无依赖、确定性回放、失败语义与可运行性，并在 PR 说明行为变化、处理录像/排行/存档兼容。
> 证据：TH20 侧计分源码快照见 [`.scratch/th20-ref/scoring/`](../.scratch/th20-ref/scoring/)；本作侧数字可用 `js/` 复核。

## 0. 判定

本作是**倍率系统**：少数固定来源 × 难度倍率 × 连击 × 章节结算，分数是乘出来的。TH20 是**来源系统**：每个动作有自己的公式，分数是资源经济（点道具、满火力、符卡、碎片）的副产物。

## 1. 本作现状（事实）

- 单一出口 [`addScore`](../js/gameCombat.js)：`raw = n × scoreMul`（趋势/实时），`v = raw × diffScoreMul × (1 + combo × BALANCE.combo.perPercent)`；`baseScore` 只记 `raw`（具体倍率见 [`DIFFICULTIES`](../js/config.js) 与 [`BALANCE.combo`](../js/config.js)）。
- 来源：击破、擦弹、道具、消弹与 Letter 奖励常数见 [`BALANCE.score`](../js/config.js)（历史取值快照见[静态快照](./archive/evidence/plans-baseline-2026-12-13.md)）。
- 结算：完美章乘 [`BALANCE.chapterPerfectMul`](../js/config.js)，再乘 Unstable 补偿倍率（见 [`finishChapter`](../js/chapterFlow.js)）。
- 连击：每击杀叠加，窗口由 `BALANCE.combo.window` 定义；Boss 章击杀少，连击基本失效。
- 分数同时是资源：Extend 按 `baseScore` 阈值发放（见 [`BALANCE.resource`](../js/config.js)），`baseScore` 不含难度倍率。
- 道具只有 `score` / `scoreL` / `life` / `bomb` 四种，power 未实现；收道具没有位置或时机决策。
- Letter 奖励只在完美（无 miss/无 bomb）时结算：要么 0，要么接近满额。

## 2. TH20 现状（事实）

- 内部计分单位是 `amount/10`，上限 999,999,999（[`damage_regions/score.cpp`](../.scratch/th20-ref/scoring/score.cpp)）。
- 点道具：`base/2 + 特珠 × base2 / ratio`；跨收集线全额，线下方按距离线性扣到 9 折；同时累计点道具数（[`item_system/rewards.cpp`](../.scratch/th20-ref/scoring/rewards.cpp)）。
- 火力：未满时加 power；**满火力后道具转为分数**（小 power 给点值、大 power 给 20000、full 给点值）。
- 符卡：`CardInf.bonus` 随耗时衰减，捕获时结算当前 bonus，并记录捕获次数与最快时间（[`card_system/finish.cpp`](../.scratch/th20-ref/scoring/finish.cpp)）。
- 资源：Life/Bomb 由碎片阈值给（3 碎片 = 1 个；普通 31 档、Extra 10 档），Extend 与分数基本解耦。
- 特殊道具（type 9–13）：填 overlay 计量、特殊计数、Bomb 计量，进入 special phase。
- 没有难度分数倍率，也没有击杀连击；HUD 分数滚动 + 浮字（[`hud_system/scoring.cpp`](../.scratch/th20-ref/scoring/scoring.cpp)、[`small_score/frame.cpp`](../.scratch/th20-ref/scoring/frame.cpp)）。

## 3. 差异

| 维度 | 本作 | TH20 |
|---|---|---|
| 分数来源 | 全局倍率 × 少数常数 | 每个动作有独立公式 |
| 分数与资源 | 分数 → Extend | 资源 → 分数（满火力、点值、符卡奖励） |
| 技巧表达 | 维持连击、完美章、选趋势倍率 | 收点线、满点值、符卡限时、特殊计量 |
| 难度 | 全局 0.5–2× 分数倍率 | 无倍率；难度改内容与碎片阈值 |
| 奖励曲线 | Letter 全有全无 | 符卡 bonus 随时间连续衰减 |
| 可读性 | 道具只有两种固定值 | 浮字带倍率、收集线、满火力转分 |

## 4. 为什么差

1. **分数是乘出来的，不是做出来的**：玩家优化的是「别死、连击别断、章别漏」，而不是「在哪收点、什么时候打快」。
2. **缺资源 → 分数这条线**：满火力、点价值、特殊计量都不存在，收道具退化成两种固定加分。
3. **奖励两极**：Letter 要么 0 要么 80 万，一次 miss 清零；TH20 的符卡奖励连续衰减，鼓励快而不是不失误。
4. **难度用倍率表达**：Easy 0.5× / Lunatic 2× 是纯数字；TH20 的分数差异来自弹幕、擦弹与收益机会本身。

## 5. 方向（只给方向）

- 让分数从**资源经济**里长出来（满火力、收点、特殊计量），而不是从全局倍率里乘出来。
- 奖励**连续化**：用时间衰减/分段结算替代全有全无。
- 难度用**内容与阈值**表达分数差，不用全局分数倍率。
- Extend 与分数**解耦**或明确分开，避免「分数即资源」把两条曲线绑死。
- 每个来源有**可读反馈**（浮字/倍率行），玩家能说出分从哪来。

## 6. 验收问题（答案不预设）

- 玩家能否说出本关分数的三个主要来源与各自条件？
- 关内是否有「收点/满火力/特殊计量」改变分数曲线的时刻？
- 难度提升是否通过内容与风险反映到分数，而不是倍率？
- 完美/捕获奖励是否连续，而不是全有全无？
- Extend 与分数是否清晰分开？
- 浮字是否让每个来源可读？

## 7. 不做什么

- 不写具体公式、常数、倍率数值；不做一次性特例。
- 不要求兼容现有数值口径：机制可替换，但需在 PR 说明行为变化，处理录像/排行/存档兼容，并跑回放与测试。
- 不引入引擎、框架或运行时依赖。

## 8. 参考索引

| 文件 | 用途 |
|---|---|
| `.scratch/th20-ref/scoring/` | TH20 计分/道具/符卡/浮字源码 |
| [gameplay.md](./gameplay.md) | 现行得分、资源与难度契约 |
| [boss-fight-plan.md](./boss-fight-plan.md) | 输出曲线与资源联动方向 |
| [content-variety-plan.md](./content-variety-plan.md) | 内容种类与变化方向 |
| [items-score-progress-plan.md](./archive/items-score-progress-plan.md) | 历史得分/道具对照基线（归档） |
