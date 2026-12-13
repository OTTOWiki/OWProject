# 弹幕节奏改进计划

> 状态：进行中的方案（非现行规格）；2026-12-13。现行机制以 [gameplay.md](./gameplay.md) 与 `js/stages/`、`js/config.js` 为准；本文只记录节奏对照、改进方向与验收口径。
> 参考数据：TH20 侧静态统计见 [`.scratch/th20-ref/ecl-rhythm-stats.json`](../.scratch/th20-ref/ecl-rhythm-stats.json) 与 [`.scratch/th20-ecl-shots.json`](../.scratch/th20-ecl-shots.json)；口径见 §6。

## 0. 范围与判定

**范围**：弹幕节奏 = 单敌发弹、章内波次、攻击段落的时间结构（何时连发、何时停顿、何时留白、难度如何改变节奏）。
**不含**：弹幕贴图与判定（`js/draw/`、[gameplay.md](./gameplay.md) 的平衡数值）、演出与屏幕效果。

**判定**：本作是「周期计时器 + 波次计时器」模型——稳定、可读、易调，但缺少连发脉冲、长留白和随难度改变的节奏形状；TH20 是「帧级脚本时间线」模型——节奏由脚本写出，可密可疏。差距主要来自时间基元，不是弹幕数量。

## 1. 本作节奏模型（事实）

| 层 | 实现 | 现状数值 |
|---|---|---|
| 单敌 | `timer(e,key,interval)` 周期计时器（[`js/stages/_shared.js`](../js/stages/_shared.js)） | `timer(` 出现 388 处，其中 231 处为字面周期，41 个不同值，中位 0.6s；<0.4s 30%、0.4–1s 38%、1–2s 28%、≥2s 4% |
| 章波次 | `installMidWave` / `installWave` 波次计时器 | 121 处 `installMidWave`；波间隔 0.5–2.5s（中位 0.7s），3–20 波（中位 7.5） |
| 章时长 | `duration` / `letterTime` | 道中章 22–36s；Boss 章 40–120s（中位 46s） |
| 难度 | 5 个全局倍率（[`js/config.js`](../js/config.js)） | 开火间隔 1.45/1.0/0.72/0.55；刷怪 1.35/1.0/0.78/0.62；弹数 0.65/1.0/1.25/1.5；弹速 0.78/1.0/1.28/1.55 |
| 多轨 | Boss 章多条 timer 并行 | 约 3–4 条/章（b6 9 章 36 次、a4 8 章 25 次） |
| 弹幕纹理 | 实体支持 `spin`/`accel`/`tGravity`/`tHoming` | 舞台内使用：`spin` 0、`accel` 0、`tSpin` 0、`tGravity` 0；`gravity` 34、`homing` 2 |

关键性质：同一 timer 每次重置为同一 `interval × _fireMul`，**节拍严格周期**；要非均匀节奏只能手搓计数器（归档 [stage-content-plan.md](./archive/stage-content-plan.md) 已记录这一点）。

## 2. TH20 参照（事实）

| 项 | 数值 |
|---|---|
| 帧级等待 `ins_23` | 1390 处：1255 处字面值 + 135 处 rank 相关（9.7%）；字面值 top：60f×222、1000f×146、120f×91、20f×91、30f×83、1f×80、10f×72 |
| 射击后等待 | 278 个 `ins_601` 中 210 个有等待；中位 60f（1s）、均值 82f；44.8% 是 30f 整数倍 |
| 连发脉冲 | 等待 ≤5f 占 23.3%，6–15f 占 13.8% |
| 留白 | ≥180f 占 11.4%，≥300f 占 6.7%（含 600f/1000f = 10/16.7s） |
| 支撑结构 | 217 个 async 子程序；2153 行 E/N/H/L rank 变体块 |
| 弹幕纹理 | 62.6% 的射击带非零 `angle_step`；42.6% 的 `speed_step ≠ 1`（含 0 急停、3 加速） |
| 波次 | 无章节波次抽象，靠脚本时间线与出怪指令 |

## 3. 差异清单

| 维度 | TH20 | 本作 |
|---|---|---|
| 时间基元 | 帧等待串行时间线 | 固定周期并行计时器 |
| 单拍可变性 | 每拍可不同（循环/变量/rank） | 每拍相同 |
| 连发脉冲 | 37.1% 等待 ≤15f | 无帧级串发，靠相位叠加 |
| 长呼吸 | 11.4% ≥180f | 无敌人内长停，呼吸在章节边界 |
| 难度 | 改节奏形状（rank 变体） | 只改速度与数量倍率 |
| 弹幕纹理 | 旋转/变速内置在射击指令 | 直线/扇形/环为主 |

## 4. 改进方向

### P1 节拍轨（最小改动，先做）

- 在 [`js/stages/_shared.js`](../js/stages/_shared.js) 增加 `installBeatTrack(e, key, steps)`：`steps = [{ wait, fire }]`，按序执行，`wait` 秒乘 `_fireMul`，末步后循环；与 `timer` 并存。
- 首个落地章：`chapter_lastgod_3`（[`js/stages/b6/letters.js:57`](../js/stages/b6/letters.js#L57)）当前 4 条 timer——fog 0.15、aim 0.4、ring 1.5、laser 0.7（`:61-73`）。改为节拍轨 `[aim 0, aim 0, aim 0.45, ring 0.45, laser 1.2, aim 0.45, aim 0.45, 留白 2.4]`，fog 保留 0.15 常驻。
- 验收（`chapter_lastgod_3`）：连续 3 拍 ≤0.45s、单次留白 2.4s；回放逐帧一致。

### P2 难度节奏形状

- 允许章内节拍轨按难度覆盖 `waits[]`；全局倍率保留为默认值。
- 首个落地章：`chapter_menbailiang_5`（[`js/stages/a4/letters.js:91`](../js/stages/a4/letters.js#L91)）当前是 `speedup * 0.55 / 1.4 / 1.5`（`:96-105`）——改成 Normal `[0.55, 1.4, 1.5]`、Hard `[0.4, 1.1, 1.2]`、Lunatic `[0.3, 0.9, 1.0]` 三套 wait 序列。
- 第二处：`chapter_alice_2`（[`js/stages/s1_alice.js:104`](../js/stages/s1_alice.js#L104)）当前 `big 2.5 / side 0.28`（`:110`/`:115`）；Hard/Lunatic 改为 `big 2.0 / side 0.22`。
- 验收：两章 Hard/Lunatic 的 wait 序列 ≠ Normal（单测断言），不只是倍率缩放。

### P3 弹幕纹理

- `spawnAimed` / `spawnRingAt` / `spawnGravityRain` 的 opts 透传实体已有的 `spin` / `accel`（[`js/entities.js:53`](../js/entities.js#L53)）；不改判定与弹速基准。
- 首个落地：`chapter_lastgod_1`（[`js/stages/b6/letters.js:16`](../js/stages/b6/letters.js#L16)）的 12 发环加 `accel: 0.15`；`chapter_menbailiang_2`（[`js/stages/a4/letters.js:26`](../js/stages/a4/letters.js#L26)）的 14 发环加 `spin: 0.06`。
- 验收：静态统计 `spin:`/`accel:` 使用数 > 0；两章回放一致；`npm test` 通过。

### P4 度量与回归

- 新增 `tools/rhythm-capture/`：输入 `--chapter <id> --difficulty <d> --seed <n>`，输出 JSON（每 0.5s 弹/秒曲线、连发占比、停顿占比、留白次数）；走现有 replay 输入，不改运行时。
- 与 [testing.md](./testing.md) 的测试矩阵接入；节奏数值变化走 `js/config.js` 评审。

**验收**：21 mode × 4 难度可产出报告；同 seed 两次输出一致。

## 5. 验收指标

- **节奏**：`chapter_lastgod_3`、`chapter_menbailiang_4`、`chapter_alice_2` 三章各至少 1 次「密 → 疏」；报告给出连发占比与留白次数。
- **难度**：`chapter_menbailiang_5`、`chapter_alice_2` 的 Hard/Lunatic wait 序列与 Normal 不同（单测断言）。
- **确定性**：同种子回放逐帧一致；录制/回放不新增状态。
- **性能与平衡**：弹幕数量沿用 `BALANCE` 上限；不改判定、弹速基准与现有难度口径（需单独评审）。

## 6. 统计口径

- TH20 侧：重建 ECL 文本静态统计；"等待"= 射击指令后的 `ins_23`；帧按 60Hz 折算；rank 变体按替换块行数统计。
- 本作侧：源码静态统计 `timer()` 字面周期，不代表运行时实际密度。
- 两边都不是逐帧回放实测，只作相对比较；TH20 的波次抽象不整体搬（见归档结论）。

## 7. 不做什么

- 不整体移植 ECL / opcode / 波次抽象：归档 [stage-content-plan.md](./archive/stage-content-plan.md) 已论证本作波次抽象更合适。
- 不改判定、弹速基准与难度数值口径；不新增运行时依赖。
- 不为节奏而节奏：没有具体章需求时，只做 P1 原语与 P4 度量。

## 8. 参考索引

| 文件 | 用途 |
|---|---|
| `.scratch/th20-ref/ecl-rhythm-stats.json` | TH20 节奏统计（等待直方图、rank 块、调制计数） |
| `.scratch/th20-ecl-shots.json` | TH20 射击事件明细（278 条） |
| `.scratch/v3.py` | TH20 ECL 射击事件解析器 |
| [stage-content-plan.md](./archive/stage-content-plan.md) | 波次/节奏结构论证（归档） |
| [content-volume-outlook.md](./archive/content-volume-outlook.md) | 内容量口径与每面弹/秒基线（归档） |
