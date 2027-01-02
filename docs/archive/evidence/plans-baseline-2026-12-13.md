# 改进方向计划 · 静态统计快照（2026-12-13）

> 状态：一次性静态统计快照，非现行规格；2026-12-13 · `main@7509c4a`（仅记录提出改进方向时的代码静态统计，后续重构后数值已随源码变化，现行数值以代码为准）。

对应进行中的方案：[弹幕节奏](../../danmaku-rhythm-plan.md)、[内容种类](../../content-variety-plan.md)、[Boss 战结构](../../boss-fight-plan.md)、[得分系统](../../score-system-plan.md)、[剧情文本与编排](../../story-plan.md)、[关卡美术](../../level-art-plan.md)。

## 1. 弹幕节奏静态统计

| 层 | 快照统计 |
|---|---|
| 单敌 `timer(` | 388 处，其中 231 处为字面周期，41 个不同值，中位 0.6s；`<0.4s` 30%、`0.4–1s` 38%、`1–2s` 28%、`≥2s` 4% |
| 章波次 `installMidWave` | 121 处；波间隔 0.5–2.5s（中位 0.7s），3–20 波（中位 7.5） |
| 章时长 `duration` / `letterTime` | 道中章 22–36s；Boss 章 40–120s（中位 46s） |
| 难度全局倍率（Easy / Normal / Hard / Lunatic） | 开火间隔 1.45 / 1.0 / 0.72 / 0.55；刷怪 1.35 / 1.0 / 0.78 / 0.62；弹数 0.65 / 1.0 / 1.25 / 1.5；弹速 0.78 / 1.0 / 1.28 / 1.55 |
| 多轨 | Boss 章约 3–4 条 `timer` 并行（b6 9 章 36 次、a4 8 章 25 次） |
| 弹幕修饰（舞台内静态计数） | `spin` 0、`accel` 0、`tSpin` 0、`tGravity` 0、`tHoming` 0；`gravity` 34、`homing` 2 |

注：本表与 §2 的 `gravity` 统计口径不同（原方案分别记录为 34 与 33），均仅代表当时静态检索结果。

## 2. 内容种类静态计数

| 项 | 快照统计 |
|---|---|
| 具名敌机 `kind` | 14（alice、van、menbailiang、rival、yimeige、duren、gundian、lastgod、dazong、icebin、patrol、mid1–3） |
| 章节对象 / 构建函数 | 202 / 128 |
| 波次 runner | 125 处 `installMidWave` / `installWave` |
| 发射调用 | 378（aimed 167 / ring 98 / aimedLaser 52 / gravityRain 32 / HLaser 18 / crossFall 11） |
| 直接构造子弹 | 115 处 `acquireBullet` |
| 敌弹视觉类型 | 6（dot / rice / talisman / medium / large / laser；shot / option / bomb 属自机侧） |
| 发射工具 | 6 个 spawn 函数 |
| 行为修饰 | `gravity` 33 处；`spin` / `accel` / `tGravity` / `tHoming` 舞台内 0 |
| 逐发调制 | 0 |

## 3. Boss 战静态统计

- 玩家射击快照：高速 5 发 / 低速 3 发直射 + 2 发自动追踪子机，冷却 0.05s，伤害 3.3 / 1.6；`playerAtkMul` 恒为 1；`atkMul` 来自随机 trend ±5–8%。
- Boss 游走快照：68 个 boss 章节中 45 个使用 `center + sin(age * k) * amp`（振幅 60–110，y 固定在 100 附近），23 个静止。
- 血池与限时快照：每 Letter 血池 2800–7200（中位约 4000，道中 boss 900–1900）；`letterTime` 40–120s（中位 46s）。

## 4. 得分系统配置快照

- `diffScoreMul`：0.5 / 1 / 1.5 / 2；连击每击杀 +1%，窗口 3s。
- 来源常数：击破 3000 / 20000 / 500000，擦弹 200，道具 1500 / 8000，消弹 100，Letter 800000（乘关卡系数与剩余时间比）。
- 结算：完美章 ×1.05，再乘 Unstable 补偿倍率。
- Extend 阈值（按 `baseScore`）：800k / 2M / 4M / 7M，之后每 4M。

## 5. 剧情文本量静态统计

- `js/dialogue.js`：23 个场景 / 95 行 / 约 2200 字；结局 3 个（A / B / EX）。
- 触发点：全游戏 20 个章节边界 hook，分布在 11 关。
- 立绘：`js/assets.js` 当时共 6 张立绘资源。

## 6. 关卡调色板色相与 hex 静态统计

- 11 套 stage 调色板色相平均离散：7/11 关 ≤34°（a4 35°、b6 79°、patrol 4° 等），s1 77°、b5 84°。
- 11 关基底色相：s1 11°、s2 208°、s3 336°、a4 35°、a5 265°、b5 313°、b6 79°、ex 287°。
- 弹幕配色：章节代码里共 44 个散落 hex，426 次使用。
