# 玩法与操作（Gameplay）

> 状态：现行玩法契约（随代码更新）

范围：玩法机制与输入。状态机、`Game.mode`、菜单入口与存档见 [architecture.md](./architecture.md)；弹幕、背景、HUD、界面的视觉与音频表现见 [ui-visual.md](./ui-visual.md)。数值/文案以 `js/config.js` 为准，本文只固定契约与落点。

## 核心机制

| 机制 | 现行契约 | 实现 |
|------|----------|------|
| 章节 Perfect | 章节成功且无 Miss/Bomb、非脚本异常 → 章分结算 ×`BALANCE.chapterPerfectMul`；Letter 超时/限时失败不发（`success=false`）。同帧击破 Boss 与被弹时先冻结章末结果和时限，决死窗裁定完再结算；决死 Bomb/Miss 不算 Perfect，Nomiss 重开当前章；无被弹时击破仍优先于超时 | `gameCombat.js updateCombat`、`chapterFlow.js finishChapter`、`chapterEnd.js` |
| 擦弹 → Edit | 擦弹 `+BALANCE.editPerGraze×grazeMul`；Boss/midboss 战再 ×`BALANCE.editPerGrazeBossMul`，`bossRef` 死亡立即回落；满 `BALANCE.editMax` 且不在被弹审核中（`arbitration<=0`）按 Item → 以自机为圆心 `BALANCE.editClearRadius` 消弹掉道具 | `gameCombat.js`、`patterns.js clearBulletsToItems` |
| 消弹与道具 | 每 `BALANCE.clearDropEvery` 颗被消敌弹掉 1 个道具（15% 升级 `scoreL`），每颗仍结算 `BALANCE.score.clearBullet`；场上道具 ≥`BALANCE.itemLiveCap` 时 `spawnItem` 静默丢弃。已消除的弹不再移动或分裂，即使寿命在同一逻辑块到期；存活弹自然到期仍可分裂 | `patterns.js`、`entities.js Bullet.update`、`gameCombat.js spawnItem` |
| 决死窗 | 被弹进入 `BALANCE.deathBombWindow` 审核窗，窗内可 Bomb 救回，否则判 Miss；决死 Bomb 计入 `stats.deathbombs` | `gameCombat.js hitPlayer/miss` |
| 屏外剔除 | 敌弹出生 `cullGrace=0.08s` 内不剔除；速度仍指向场内时保留（回场弹/雨弹第一帧不消失）；敌方激光未传 `life` 时不按时间销毁，只靠出屏 | `entities.js Bullet.update/_cullAllowed` |
| Unstable | 章节 `unstable: true` 时从 `UNSTABLE_POOL` 不放回抽取并合并：后三面（A/B 4–6 面）与 EX 叠 2–3 个，其余 1 个；实时生效 `atkMul/scoreMul/fog/noBomb/bombCost`，负面效果在章 NMNB 结算按 `compMul` 补偿 | `config.js`、`chapterFlow.js startChapter` |
| Combo | 击破 +1、窗口 `BALANCE.combo.window`；实时得分 ×(1+`BALANCE.combo.perPercent`×combo)（每连击按 `BALANCE.combo.perPercent` 加成），只乘实时得分、不计入 `baseScore`；Perfect 的基础分奖励按本章不含 Combo 的基础分增量计算，显示分奖励仍按实时章分计算；版面与 HUD 同显连击/倍率/剩余窗口 | `gameCombat.js addScore`、`chapterFlow.js finishChapter`、`gameDraw.js`、`hud.js` |
| 续关 | 每次 Game Over 先过成绩排行；`continuesLeft=BALANCE.continue.max`（练习/Nomiss 除外）时可「继续」：残机/Bomb=`BALANCE.continue.lives/bombs`、`score/baseScore/extendCount` 清零（Extend 从首门槛重计，hiscore 保留）、排行榜标「续」、`game.recording=false` 不再录像 | `Game.continueRun`、`chapterFlow.js finalizeGameOver` |
| 默认资源 | 开局残机/Bomb 与上限由 `BALANCE.startLives/startBombs/maxLives/maxBombs` 决定；Stage Select 全开放不锁关 | `config.js`、`game.js` |
| Nomiss | `miss()` 返回重开请求，由 `chapterFlow.applyCombatResult` 回滚进章快照、回带 BGM 并重开，不扣残机或 Game Over；旧战斗帧立即退出，不消费新尝试资源；生命道具禁用；进度写 `gunwei_nomiss_progress`；不录像、不入榜 | `gameCombat.js miss`、`chapterFlow.js applyCombatResult/startChapter` |
| 排行榜条目 | 条目含 `score`、`duration`（秒）、`furthestChapterId`、`stageReached`（`chapterLabel.js` 从章节数据生成）、`continued`、`cheat`；练习/Nomiss 不入榜 | `chapterFlow.js submitRanking`、`ranking.js` |

## 自机 / 难度

| 项 | 契约 |
|----|------|
| 自机 | `PLAYER_DEFS`：`yinquan` 饮泉思源、`shama` 誓约沙玛；操作与火力机制同源，剧情与 5 面对手随自机切换（`js/stages/a5/letters.js`） |
| 常规难度 | `easy` / `normal` / `hard` / `lunatic`；中文名（这么菜啊 / 白银 / S6第一个王者 / 职业选手）与参数均以 `DIFFICULTIES` 为准 |
| Extra 难度 | `DIFFICULTIES.extra`：参数复制 `lunatic`、文案独立；仅 `mode==='extra'`（Extra Start / Stage Select EX）可选（`startMode.js extraDifficultyIds`） |
| 缩放字段 | 难度只缩 `bulletSpeed` / `fireInterval` / `spawnMul` / `bulletCount` / `grazeMul` / `scoreMul`；残机/Bomb/决死窗/资源掉落全难度共用 `BALANCE` |
| 资源与敌血 | Extend/掉落见 `BALANCE.resource`；基础敌血由章节配置，同一配置不随难度变化（`Game.start` 固定 `enemyHpMul=1`）；敌机开火间隔按难度缩放 |

## 章节倍率与 EX 开场

章节倍率缺省为 1。发数按难度 `bulletCount × bulletMul` 缩放后做弹型的奇偶修正，敌弹速度乘 `bulletSpeed × bulletSpeedMul`，敌机开火间隔乘 `fireInterval ÷ fireRateMul`。刷怪间隔仍由 `spawnMul` 控制。`timeMul` 乘在 `duration` 上限、Letter 时限及 `installMidWave` 波次上限上，后两项四舍五入。清完末波可提前结束；纯辅压按时限结束。

| 章节 | 道中规则 |
|---|---|
| #129–130 | 发数倍率 30，开火频率 ×2.5，弹速 ×1.5，章时 ×1.5（上限 18 秒、最多 11 波） |
| #131 | 双侧敌机发数倍率 10 |
| #132 | 上限 24 秒；单波两行五列直接驻留上半场，不可击破；开火频率 ×1.5，弹速 ×0.75，每次环弹起始角独立偏移 ±0.8 弧度 |
| #133 | 竖落辅压与不可击破的移动敌机并存，敌机出屏离场 |
| #134 | 十字落每波整体向右偏移 [0, 1) 个列距，各列独立抖动 ±0.35 个列距 |

## 弹种

| 类型 | 判定半径 `r` | 绘制尺寸 `w×h` | 备注 |
|------|--------------|----------------|------|
| `dot` | 3 | 8×8 | 基础弹 |
| `rice` | 2 | 12×6 | 常态固定黑白/银白金属外观，强制不使用弹色 tint；擦弹紫光提示保留 |
| `talisman` | 4 | 16×8 | 朱印层不 tint |
| `medium` | 6 | 16×16 | |
| `large` | 12 | 32×32 | |
| `laser` | 5 | 10×80 | 敌激光未显式传 `life` 时不按时间销毁，只靠出屏 |

- 判定半径在 `entities.js hitR()`，绘制尺寸在 `visualSize()`；视觉尺寸可大于判定，判定以 `entities.js` / `collision.js` 为准。
- 视觉：`js/draw/bulletArt.js` 把 `assets/bullets/` 灰度 body/hi 按弹色合成（halo×弹色 → body×弹色 multiply → seal → hi screen）并缓存 sprite。20 张弹幕贴图是启动必需素材：任一预载失败即启动失败（报错 + 重新加载），无程序化回退。视觉细节见 [ui-visual.md](./ui-visual.md)。
- 运动修饰符：`spin` / `accel` / `gravity` / `homing` 为持续性；可传 `tSpin` / `tAccel` / `tGravity` / `tHoming`（秒）限定时长，不传 = 永久，到期自动清除（`entities.js _tickMods`）。
- `onSplitAtY` 是场内高度分裂条件：存活母弹穿越该高度才分裂，主动清除、出屏和寿命销毁不触发它；第 113 章使用 `y=400`，不因难度速度变化而丢失分裂。没有该条件的存活弹仍按原寿命回调。
- `spawnCrossFall` 用 `lanes` 表示基数；`spawnAimed` 的扇形基角与发数奇偶分开表达，显式 `baseAngle` 同样适用于奇/偶扇形。固定结构与发数缩放契约见 `patterns.js`。
- 第 83 章交叉落弹的基数为五列；第一面 Alice 末卡左右交替；第 128 章五种候选弹包含 `large`。对应出弹与第 113 章分裂回归见 [cases-stage-remediation.js](../test/cases-stage-remediation.js)。

## 操作

| 动作 | 桌面默认 | 触屏 |
|------|----------|------|
| 移动 | 方向键 / WASD（对角归一化） | 版面全屏相对拖动：位移 ×`TOUCH_DRAG_SCALE`（0.5 硬约束），按绝对目标跟随 |
| 低速 | Shift | 按住「低速」操作条 |
| Shot / Bomb / Item | `Z` / `X` / `C`（`DEFAULT_KEYS`） | 自动射击；Item/Bomb 单次指针按下 |
| 暂停 | `Esc` | 「暂停」按钮 |

- 触屏移动事件面是 `#screen-game` 全屏（按钮/叠加层/面板控件除外）；首个触点独占手势，附加触点不重置；相对按下点拖动 ×0.5 生成绝对目标，自机按桌面同速平滑追平，抬手/取消/失焦立即停止并释放移动/射击；取消或拖动不产生轻点（Item/Bomb/Pause 为单次指针动作，低速键按住/释放成对）；无死区、方向连续，不做 8 向离散映射；低速只由低速键触发。关闭移动端限速后拖动仍生效，但写入作弊标记（回放/排行标「作弊」）。（`input.js`、`entities.js Player.update`）
- 键位重绑：拒绝保留键（方向键、WASD、Enter、Esc、Space）与其它动作已占用的键，设置页提示行反馈；对局暂停中打开设置不可改键（回主菜单再改）；保存后 `main.js onSettingsChange` 调 `Input.reloadKeys()` 立即同步（`ui.js keyBindError`）。
- 单击发射：录制中切换本局不生效（设置仍持久化、下一局生效），回放中不应用，保证录像头 `shotToggleMode` 与全程帧一致（`game.js applySettings`）。
- 坐标系/视口硬约束（`450×600`、移动端 0.5 viewport、仅横屏、触控映射）见 [architecture.md](./architecture.md)。

## 相关文档

- 状态机 / `Game.mode` / 菜单入口 / 存档：[architecture.md](./architecture.md)
- 弹幕、背景、HUD、界面的视觉与音频：[ui-visual.md](./ui-visual.md)
