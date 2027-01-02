# Boss 战结构方向（输出 / 游走 / 数值）

> 状态：进行中的方案（非现行规格）；2026-12-13。现行机制见 [gameplay.md](./gameplay.md)；本文只给方向与验收，不写具体数值、弹型或运动曲线设计。
> 前提：允许激进机制修改——可替换现有机制（火力/得分/阶段/节奏/种类），不局限于调参；必须保留纯前端无依赖、确定性回放、失败语义与可运行性，并在 PR 说明行为变化、处理录像/排行/存档兼容。
> 证据：TH20 侧静态统计见 [`.scratch/th20-ref/boss-fight-stats.json`](../.scratch/th20-ref/boss-fight-stats.json)，相关源码快照见同目录；本作侧数字可用 `js/` 复核。

## 0. 判定

Boss 的血量与限时是症状，不是根因。根因是三者互锁：**玩家输出固定且自动、Boss 游走是公式、超时是硬墙**。只调 HP/时间，结果只是木桩更肉或更赶。

## 1. 现状（事实）

### 1.1 玩家输出

- 2 个角色，[`PLAYER_DEFS`](../js/config.js) 主要区分配色与名称，[`spawnPlayerShot`](../js/patterns.js) 对两者共用同一套发射逻辑。
- 主射击由高速/低速直射与自动追踪子机组成，具体发数、冷却与伤害以 [`BALANCE`](../js/config.js) 为准。
- `playerAtkMul` 恒为 1；`atkMul` 只来自随机 trend；道具只处理 `score` / `scoreL`（见 [`collectItem`](../js/gameCombat.js)），power / life / bomb 掉落增益未接入火力成长。
- 推论：关内 DPS 基本固定，子机自动追踪 ⇒ 输出不依赖瞄准与站位。

### 1.2 Boss 游走

- 多数 boss 章节使用正弦横摆公式（`center + sin(age * k) * amp`，y 基本固定），其余保持静止（具体统计见[静态快照](./archive/evidence/plans-baseline-2026-12-13.md)）。
- 没有插值、加速度、目标点、瞬移；移动是公式，不是可编排的运动。
- TH20：运动指令 400–439 覆盖位置、速度/角度、加速度、角速度、带时长插值、相对移动、追目标与镜像变体（[`enemy_opcode_movement.cpp`](../.scratch/th20-ref/gameplay/enemy_opcode_movement.cpp)）；每个 boss 阶段平均 5–6 条（st01 30 条、st07 113 条，见 stats）。

### 1.3 数值（阈值见 stats）

- 本作：各 Letter 血池与 `letterTime` 写在 `js/stages/`（快照范围见[静态快照](./archive/evidence/plans-baseline-2026-12-13.md)），超时 = **章节失败**（见 [`evaluateChapterEnd`](../js/chapterEnd.js)）。
- TH20：阶段血量 2000–9000（另有 12000–23200 的阶段），每阶段 35–120s（道中 8–23s）；超时 = **切下一阶段**（[`enemy_damage.cpp`](../.scratch/th20-ref/gameplay/enemy_damage.cpp)），HUD 显示剩余时间与最快记录。

## 2. 为什么差（互锁）

1. **输出自动化**：子机自动追踪、DPS 固定，玩家不需要瞄，站桩按住射击即可。
2. **Boss 不动或公式动**：没有由走位产生的输出窗口，追打退化为原地输出。
3. **硬超时 + 后期血厚**：难度来源变成弹幕密度与血条长度，计时变成赶时间。

TH20 的输出成长曲线、编舞式走位、相位软超时三者互相支撑；本作缺其中任一环，另外两环也会失效。

## 3. 方向（只给方向）

- **输出曲线**：让火力/子机/瞄准在关内成长，并让不同角色或射击模式产生不同的 DPS 曲线与输出条件。
- **游走曲线**：把 Boss 移动从公式改成可编排的运动数据（目标点、速度、加速度、插值、瞬移），弹幕原点随移动；具体曲线由实现 PR 定。
- **数值联动**：HP 用「期望 DPS × 阶段时长」反推；计时从失败墙改为阶段预算（超时推进而非判负）。
- 三者必须一起改；建议顺序是输出曲线与走位能力先行，最后重配 HP/时间。

## 4. 验收问题（答案不预设）

- 关内玩家是否感到火力变化（子机、伤害或输出条件）？
- 不同角色/射击模式是否需要不同打法（瞄准、站位、风险）？
- Boss 是否在战斗中明显改变位置，并因此改变弹幕压力？
- 玩家是否为了输出窗口而移动，而不只是底部躲弹？
- 超时是否让战斗推进，而不是直接判负？
- 新章 HP/时间是否由期望 DPS 反推，TTK 落在目标带宽？

## 5. 不做什么

- 不写具体 HP、时长、弹型或运动曲线数值；不做一次性特例。
- 不要求兼容现有数值口径：机制可替换，但需在 PR 说明行为变化，处理录像/排行/存档兼容，并跑回放与测试。
- 不引入引擎、框架或运行时依赖。

## 6. 参考索引

| 文件 | 用途 |
|---|---|
| `.scratch/th20-ref/boss-fight-stats.json` | TH20 阶段数/血量/限时/运动指令统计 |
| `.scratch/th20-ref/player_entity/power.cpp`、`firing.cpp` | TH20 火力/子机/伤害结构 |
| `.scratch/th20-ref/gameplay/enemy_opcode_movement.cpp` | TH20 运动指令全集 |
| `.scratch/th20-ref/gameplay/enemy_opcode_state.cpp`、`enemy_damage.cpp` | TH20 阶段血量/限时/超时推进 |
| [content-variety-plan.md](./content-variety-plan.md) | 弹种/怪种的维度方向 |
| [danmaku-rhythm-plan.md](./danmaku-rhythm-plan.md) | 弹幕节奏方向 |
