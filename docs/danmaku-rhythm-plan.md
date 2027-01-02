# 弹幕节奏改进计划

> 状态：进行中的方案（非现行规格）；2026-12-13。现行机制以 [gameplay.md](./gameplay.md) 与 `js/stages/`、`js/config.js` 为准；本文只给节奏方向与验收，不写具体拍点、参数或命名章节；具体设计在实现 PR 内决定。
> 前提：允许激进机制修改——可替换现有机制（火力/得分/阶段/节奏/种类），不局限于调参；必须保留纯前端无依赖、确定性回放、失败语义与可运行性，并在 PR 说明行为变化、处理录像/排行/存档兼容。
> 参考数据：TH20 侧静态统计见 [`.scratch/th20-ref/ecl-rhythm-stats.json`](../.scratch/th20-ref/ecl-rhythm-stats.json) 与 [`.scratch/th20-ecl-shots.json`](../.scratch/th20-ecl-shots.json)；口径见 §6。

## 0. 范围与判定

**范围**：弹幕节奏 = 单敌发弹、章内波次、攻击段落的时间结构（何时连发、何时停顿、何时留白、难度如何改变节奏）。
**不含**：弹幕贴图与判定（`js/draw/`、[gameplay.md](./gameplay.md) 的平衡数值）、演出与屏幕效果。

**判定**：本作是「周期计时器 + 波次计时器」模型——稳定、可读、易调，但缺少连发脉冲、长留白和随难度改变的节奏形状；TH20 是「帧级脚本时间线」模型——节奏由脚本写出，可密可疏。差距主要来自时间基元，不是弹幕数量。

## 1. 本作节奏模型（事实）

| 层 | 实现 | 结构特征 |
|---|---|---|
| 单敌 | `timer(e,key,interval)` 周期计时器（[`js/stages/_shared.js`](../js/stages/_shared.js)） | 周期多为固定字面值（统计见[静态快照](./archive/evidence/plans-baseline-2026-12-13.md)） |
| 章波次 | `installMidWave` / `installWave` 波次计时器 | 固定间隔 + 有限波次 |
| 章时长 | `duration` / `letterTime` | 写在 `js/stages/` 各章定义 |
| 难度 | 全局倍率（[`DIFFICULTIES`](../js/config.js)） | 统一缩放 `fireInterval` / `spawnMul` / `bulletCount` / `bulletSpeed`，不改节奏形状 |
| 多轨 | Boss 章多条 `timer` 并行 | 多周期叠加制造密度变化 |
| 弹幕纹理 | 实体支持 `spin`/`accel`/`gravity`/`homing` 与 `t*` 时限 | 舞台代码主要使用 `gravity`，`spin`/`accel` 基本未接入（见[静态快照](./archive/evidence/plans-baseline-2026-12-13.md)） |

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

### P1 节拍轨（能力，最小改动）

- 在 `js/stages/_shared.js` 增加串行节拍原语：一只怪一条按序执行的 waits 轨，每步执行一次发弹，步间可停不同时长；与 `timer` 并存，`_fireMul` 对所有 wait 生效，确定性、可回放。
- 具体 API 形状与首个落地章由实现 PR 定；本文只要求能力能表达「连发 → 停顿 → 留白」。
- 验收：新增能力至少在 1 个 Boss 章落地，且该章实拍/回放中能指出连发、停顿、留白三段。

### P2 难度节奏形状

- 方向：难度差异除了倍率，还应允许改变节奏形状（如某章在 Hard/Lunatic 有不同 wait 序列）。
- 覆盖数据放在 `_shared.js` 与章节数据，不散落 per-difficulty 分支。
- 验收：至少 1 章的难度差异是 wait 序列差异而非倍率（单测断言）。

### P3 弹幕纹理

- 方向：让弹幕具备旋转/变速纹理，而不只是直线/扇形/环。
- `spawnAimed` / `spawnRingAt` / `spawnGravityRain` 透出实体已有的 `spin` / `accel`；不改判定与弹速基准。
- 验收：至少 1 处弹幕使用 `spin` / `accel`，回放一致，`npm test` 通过。

### P4 度量与回归

- 新增 `tools/rhythm-capture/`：按章节与难度输出弹/秒曲线、连发/停顿/留白比例；走现有 replay 输入，不改运行时。接口在实现 PR 定。
- 与 [testing.md](./testing.md) 测试矩阵接入；节奏数值变化走 `js/config.js` 评审。
- 验收：全部 mode × 难度可产出报告；同 seed 两次输出一致。

## 5. 验收指标

- **节奏**：采用节拍轨的章节必须能表达至少 1 次「密 → 疏」；报告给出连发占比与留白次数，具体阈值在首个落地 PR 定。
- **难度**：至少 1 章的 Hard/Lunatic 与 Normal 是 wait 序列差异，不是仅倍率。
- **确定性**：同种子回放逐帧一致；录制/回放不新增状态。
- **性能与平衡**：弹幕数量与判定可随机制重定，但需单独评审并在 PR 说明；渲染性能上限（同屏弹量、40fps）沿用，除非另行评审。

## 6. 统计口径

- TH20 侧：重建 ECL 文本静态统计；"等待"= 射击指令后的 `ins_23`；帧按 60Hz 折算；rank 变体按替换块行数统计。
- 本作侧：源码静态统计 `timer()` 字面周期，不代表运行时实际密度。
- 两边都不是逐帧回放实测，只作相对比较；TH20 的波次抽象不整体搬（见归档结论）。

## 7. 不做什么

- 不整体移植 ECL / opcode / 波次抽象：归档 [stage-content-plan.md](./archive/stage-content-plan.md) 已论证本作波次抽象更合适。
- 不要求兼容现有节奏/难度口径：可以替换时间模型，但需在 PR 说明行为变化并跑回放与测试；不新增运行时依赖。
- 不为节奏而节奏：没有具体章需求时，只做 P1 原语与 P4 度量。

## 8. 参考索引

| 文件 | 用途 |
|---|---|
| `.scratch/th20-ref/ecl-rhythm-stats.json` | TH20 节奏统计（等待直方图、rank 块、调制计数） |
| `.scratch/th20-ecl-shots.json` | TH20 射击事件明细（278 条） |
| `.scratch/v3.py` | TH20 ECL 射击事件解析器 |
| [stage-content-plan.md](./archive/stage-content-plan.md) | 波次/节奏结构论证（归档） |
| [content-volume-outlook.md](./archive/content-volume-outlook.md) | 内容量口径与每面弹/秒基线（归档） |
