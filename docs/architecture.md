# 架构与契约（Architecture）

> 状态：现行架构契约（随代码更新）

范围：坐标硬约束、目录与模块职责、状态机与模式、章节流、存档、版本。玩法数值与输入规则见 [gameplay.md](./gameplay.md)，测试见 [testing.md](./testing.md)，UI/视觉见 [ui-visual.md](./ui-visual.md)，背景系统见 [level-backgrounds.md](./level-backgrounds.md)。冲突时以可运行代码为准，并在本次改动内同步本文档。

## 坐标系硬约束

- `LOGICAL_W=450`、`LOGICAL_H=600`（`js/config.js`）；`<canvas id="playfield" width="450" height="600">` **禁止**运行时改 `width`/`height`。
- 触屏坐标：`client * (canvas.width / rect.width)` → 逻辑坐标；`.playfield-wrap` 恒按 450:600 等比内嵌，画布 CSS 盒与逻辑坐标同比，映射才精确。
- **移动端视口缩放 0.5 是硬约束**：`index.html` 的 viewport 使用 `initial-scale=0.5, maximum-scale=0.5, user-scalable=no`，不得修改；它与触控位移系数 `TOUCH_DRAG_SCALE=0.5` 是两件事。
- **移动端仅横屏**：竖屏显示全屏旋转引导 `#rotate-gate`；进行中的对局先暂停，不提供竖屏战斗版面。触屏横屏（`orientation: landscape` + `pointer: coarse`）统一三栏：中央为 `450:600` 版面，默认左栏为战斗动作区（底部 `Bomb` / `Item` / `低速` 拇指区，顶角独立 `暂停`，竖排标题作暗色背景衬底），右栏专用于完整、无滚动的 HUD（直接展示完整分数，不缩略）；设置中切换「右手按键」时整栏镜像（左 HUD、右动作区与右上暂停），并镜像上行 `Bomb`/`Item` 使 `Bomb` 位于外侧。按键尺寸与字号按流体高度适配 `0.5` 视口缩放并支持紧凑/标准/大号预设。非触屏窄/短横屏（`pointer: fine`）保持两栏（版面 + 紧凑 HUD），桌面宽屏（`min-width:1101px` + `pointer: fine`）保留大号三栏 HUD。移动端版面向下预留 24px 给 ENEMY 标记，避免 `.game-layout` 的 overflow 裁掉版面下标。
- 竖屏门禁是持续的运行许可：转场等待或游戏已开始时切入竖屏均冻结逻辑并清理瞬态输入；回到横屏仍保留暂停，需要玩家手动继续。录像保持自身控制逻辑，竖屏冻结、回横屏恢复回放。
- 版面画布无 CSS 边框，装饰由外围容器承载；Letter 卡是版面内右上角叠加层，不占用版面布局；Boss 标记贴底边。HUD 详情用原生 `details.open`，横屏始终展开，不依赖 `::details-content`。
- 触屏选择屏（模式/难度/自机）：coarse pointer 下两段式——轻点未选项只切换焦点，再点选中项确认；左上角固定返回键，保证所有难度/模式可触达。
- 菜单按住方向键由 `config.MENU_REPEAT` 驱动（首延迟/间隔见 config），与系统键盘连发无关；确认/返回/删除始终边沿触发，设置屏左右调值不自动重复。
- 视觉呈现细节（布局断点长什么样、动画时长）见 [ui-visual.md](./ui-visual.md)。

## 目录（要点）

```
LICENSE / CONTRIBUTING.md / AGENTS.md / README.md
index.html
css/                       # shell/menu/selection/secondary/battle-layout/overlay/interstitials/style，按 index 顺序加载
playwright.config.mjs
.github/workflows/test.yml  # CI：Test + E2E 两个 job
.githooks/                  # pre-commit：VERSION+1（npm run hooks:install）
js/
  main.js                   # 组装 Input / Audio / Background / Game / UI
  loadingPetals.js          # 加载落花：局部 CSS transform + 进度→playbackRate
  config.js                 # LOGICAL_*、BALANCE、DIFFICULTIES、Unstable、说明书
  version.js / git-hash.js
  game.js                   # Game 门面：主循环、spawn API、状态字段
  gameDraw.js / gameOverlay.js / gameCombat.js / combatEdges.js / chapterFlow.js / chapterEnd.js / chapterProgress.js / hud.js
  runStats.js / collision.js / patterns.js / entities.js / spawnScale.js
  draw/                     # drawUtils + bulletArt + bulletDraw / enemyDraw / playerDraw / itemDraw（index 聚合）
  stages/                   # index 聚合；s1–s3、patrol、a4–a6/、b4–b6/、ex_van/ex_mid/ex_mid_0_31/ex_mid_32_61/ex_shared；_shared + stageContext + archetypes
  ui.js / sceneCurtain.js / selectionMotion.js / practiceForm.js / menuNav.js / menuRepeat.js / settingsForm.js / startMode.js / chapterLabel.js
  historyScreen.js / historyVersions.js
  ranking.js / rankingScreen.js / scoreRanking.js / replay.js / replayCodec.js / replayStore.js / replayScreen.js / rng.js
  input.js / audio.js / storage.js / debug.js / debugBullets.js
  bg3d/                     # 唯一版面 3D：materials、geometry、stage3d、cameraDirectors、scenes/<stage>、threeLoader、textTexture、assets、palettes
  bgModes.js / playfieldBg.js / stageBackdrop.js
  sprites.js / assets.js
  pool.js                   # 泛型对象池（bullet/item/particle 共用）
  bulletPool.js / itemPool.js / particlePool.js
  dialogue.js
test/                       # CLI 测试零第三方（npm test）；test/e2e/ = Playwright；e2e-results.js = /test 页展示
assets/                     # bg portraits sprites ui bullets sfx/*.flac bgm/*.ogg；NOTICE.md = 素材授权说明
tools/                      # 发布/hooks/格式转换；asset_sources、bg-assets/layer_cache；bullet-assets（生成/预览/校验）；sfx-assets（编排/合成/codec）；bg3d-textures、bg3d-capture
functions/api/              # CF Pages Functions（History 等）
docs/                       # 文档索引、现行契约、归档（非运行时）
```

兼容 re-export：`stages/a4_menbailiang.js` 等 → 对应 `a4/`… 子目录；新增内容写子目录。

## 模块职责

| 模块 | 做什么 | 别在这里做 |
|------|--------|------------|
| `config.js` | 数值、难度、文案常量 | 游戏逻辑 |
| `loadingPetals.js` | 加载落花纯函数 + 局部 CSS 动画控制器 | 游戏逻辑 / 资源预载 |
| `game.js` | 对局启动/主循环、spawn API、续关与暂停操作；调试命令是明确的公开操作，不动态挂载私有转发 | 弹幕公式、章流程细节 |
| `chapterFlow.js` | 章开/结、对话、路线、结局、面过渡；`advanceCombat` 提交战斗返回的章末/重开/Game Over 结果 | 逐帧弹幕 |
| `gameCombat.js` | 战斗帧、Bomb/Miss、得分、道具、collision 消费；返回生命周期结果，不导入章流程 | 对话/路线、直接重开或结算 |
| `combatEdges.js` | 停帧期 X/C 边沿缓冲（capture/consume/clear） | 战斗推进 / 输入事件绑定 |
| `chapterEnd.js` | 章结束条件纯函数 | 改 game 状态 |
| `chapterProgress.js` | 进章时计算静态 Letter 序号、总数与剩余数，HUD 帧内只读结果 | DOM / 对局状态修改 |
| `runStats.js` | 对局统计纯格式化（用时/统计行） | 改 game 状态 |
| `menuRepeat.js` | 菜单按住重复调度（首延迟/间隔，计时器可注入） | 菜单业务/游戏逻辑 |
| `chapterLabel.js` | 章节展示标签（`Stage N`）纯函数，不读 DOM | 章流程 / UI |
| `collision.js` | 碰撞几何；`runCollisions` 返回事件 | 得分/掉落/SFX |
| `stages/*` | 章节定义 + 刷怪 | 全局状态机 |
| `stages/archetypes.js` | 道中敌机属性与 timer，开火条目直接调用 `fire(game,en)` | 章流程 / 字符串弹幕语言 |
| `patterns.js` | 弹幕工具 | UI / 存档 |
| `entities.js` | 实体 update（含判定半径 `hitR`） | 绘制（在 `draw/`） |
| `draw/bulletArt.js` | 写实弹幕贴图：启动期预载（失败=启动失败）、`assets/bullets/*.avif` 按弹色合成运行时 sprite、laser strip；缓存；每帧每弹 1 次 `drawImage` | 弹幕运动 / 判定 / 关卡数据 |
| `debugBullets.js` | 弹种调试台：运行时章节 9001、9 种弹静态陈列、按 `collision.js` 同源几何画真实判定 | 正常关卡列表 / 玩家可见流程 |
| `pool.js` | 泛型对象池（`acquire`/`release`/`releaseList`/`purgeDead`） | 实体语义 |
| `spawnScale.js` | 敌机/敌弹难度缩放 | 关卡编排 |
| `ui.js` / `settingsForm.js` / `practiceForm.js` | 页面激活、菜单、设置和练习表单；设置的 DOM 元数据同时定义导航与控件 | 碰撞得分 |
| `sceneCurtain.js` / `selectionMotion.js` | 各自拥有场景幕布/可逆选择动画的采样、取消与资源清理 | 表单和页面业务规则 |
| `bg3d/stage3d.js` | 版面唯一背景：450×600 WebGL 舞台；场景独立时钟、镜头导演、HDR 后处理与印刷分级、场景过渡、雾/粒子；构造/后处理/贴图/运行期失败上报，不降级出画 | 章节流程 / 弹幕 |
| `tools/bg3d-capture/capture.mjs` | 用正式舞台和素材按镜头节拍采集背景截图、像素与绘制指标 | 游戏运行时 / 判断画面审美 |
| `bg3d/cameraDirectors.js` | 21 mode 的独立镜头导演，确定性、不进玩法随机流 | 渲染管线 / 场景几何 |
| `bg3d/materials.js` / `bg3d/geometry.js` | 共享纹理/PBR/IBL 生命周期；几何、Billboard 和场景道具直接消费材质；照片贴图未预载即失败 | 章节和场景叙事编排 |
| `bgModes.js` | stageKey→mode 唯一登记；`PLAYFIELD_BG_TEX`（scene plate）/`STAGE_BACKDROP`（外围底材）路径 | 几何绘制 / 文件路径 |
| `playfieldBg.js` | 版面 3D 包装：`createPlayfieldBackground`、`setMode/update/draw`、失败一次性上报；`preloadPlayfieldBg` 失败即启动失败 | 场景内容 / 渲染管线 |
| `stageBackdrop.js` | 外围 `.stage-bg` 每面底材切换（淡入）；底材为启动期必需资源，缺图报错 | 版面 Canvas |
| `sprites.js` | 按路径共享图片与完成通知，别名和重复预热复用同一加载结果；必需图片失败上报启动错误 | 对局逻辑 / 静默素材替换 |
| `rng.js` | 种子 PRNG（mulberry32）+ `withSeededRng` | 业务逻辑 |
| `ranking.js` | 排行榜纯函数 + localStorage（按难度 top10） | UI / 录像 |
| `rankingScreen.js` / `scoreRanking.js` | 排行榜屏（难度切换 + 列表）/ 成绩排行结算弹层（名次高亮 + 机签 + 保存/取消） | 游戏逻辑 |
| `replay.js` | 录像：RLE 编解码、回放游标、虚拟输入；v1 旧格式为冻结分支 | 存档 I/O |
| `replayCodec.js` | 录像每帧紧凑输入（掩码 + flags + 可选触摸坐标） | 回放状态机 |
| `replayStore.js` | 录像帧数据 IndexedDB + localStorage 索引 | 游戏逻辑 |
| `replayScreen.js` | 录像列表屏（播放/删除/导出/导入） | 游戏逻辑 |
| `historyScreen.js` / `historyVersions.js` | History 屏与 `/api/versions` 数据拉取/格式化 | 游戏逻辑 |
| `js/bg3d/` 细节 | 见 [level-backgrounds.md](./level-backgrounds.md) | — |

出怪/出弹必须走 **`game.spawnEnemy` / `game.spawnBullet`**，勿直接 push `enemies` / `playerBullets` / `enemyBullets`（后两者为权威分表）。

## 状态与模式

**`Game.state`**：`playing` | `dialogue` | `routeSelect` | `stageTransit` | `gameover`；暂停用 `paused` 标志（不是 state）；结局对话处于 `dialogue`，另设 `endingCinematic` 标志，进入结算后为 `gameover`。
主菜单/设置/排行榜等是 `ui.js` 编排的 UI 屏幕，不属于 `Game.state`。

**`Game.mode`**：`story` | `practice` | `stage` | `extra` | `nomiss`。入口策略见 `startMode.js`（Stage Select 进 EX / 主菜单 Extra Start → `extra`）。

- **Nomiss**：Start Game 后先选普通模式 / Nomiss，再选难度与自机；有 `gunwei_nomiss_progress` 时从保存的下一章续接，否则从第 1 章开始。被弹不扣残机不 Game Over，回滚进章快照重开当前章；禁录像、进度持久化、仅暂停结算或结局结算，不入榜。
- **练习模式**：难度用内联标签选择（`DIFFICULTIES`），关卡用标签单选（按 `stageSelectEntries` 分组），章节列表只显示当前关卡的章节（`practiceChapterGroups`）；记住上次选择（`gunwei_practice`）；不经难度页，直接选自机。
- **录像回放**：`Game.replaying` 是独立标志。回放复用同一状态机，输入来自录像快照、随机数来自录像头种子；回放时禁用普通暂停、成绩写入和调试干预，退出时恢复真实输入。离开录像页或再次播放会使旧请求失效；启动抛错时停止失败对局并返回可操作的列表。
- **录像格式**：`REPLAY_VERSION=3`，每帧为 `[steps, downMask, pressMask, flags, ...触摸坐标]`（`replayCodec.js`）；flags 位 8=触屏低速、位 9=本帧移动端限速、位 10=暂停期间取消待消费 Bomb/Item 边沿（回放下一有效帧先清空）。只读取当前 v3；旧版本录像不兼容，导入报「不支持的录像版本」。触屏相对拖动仍记录绝对目标，抬手后 `virtualMove` 清空。录像头携带 `mobileSpeedLimit` 与 `cheat`，`endState.letters` 记录 Letter 尝试/收取/最佳用时，列表显示 `Letter x/y`；关闭限速并实际触屏拖动的对局标「作弊」。导入/播放前校验自机、难度、模式、正整数起始章、正 `steps` 和有界 RLE `count`，以及可消费的键位/Letter 项。坏文件在录像屏报错，不进入回放；坏索引逐条隔离，不阻断其余条目。
- **兼容范围**：录像只读当前格式，跨构建的模拟轨迹或结算不保证完全一致；回放按当前构建的章末裁定、消弹分裂与计分规则运行。已保存成绩不做批量迁移。

## 章节流

1. 前三面：章节 id **1–22**
2. 3 面后：|倾向| ≥ `BALANCE.tendencyThreshold` 进 A/B；否则巡查 **23–24**
3. 拦截胜 → `routeSelect` 手选 A/B
4. A 线（门百梁 → 对手 → 一美个）/ B 线（赌人 → 棍电 → 拉斯特）→ 对应结局；**EX** 自 id **129**
5. 每面多 mid + midboss + 多 Letter（中立拦截 23–24 例外：仅 2 个 Letter Boss，无道中）；以 `js/stages/` 为准

编号约定：章节 id 共 **1–128**（1–22 主线、23–24 巡查、25–128 A/B），**EX 自 129**；用户任务里的 `#N` 默认指章节 id，issue/PR 引用用链接。

进章时由 `chapterFlow.js` 根据当前关卡的中 Boss 位置和下一章类型确定[镜头阶段](./level-backgrounds.md)，同一背景内的续章保持镜头连续。阶段只影响背景表现。

章节字段：`id, name, stage, stageKey, kind, music, bg, duration?, unstable?, dialogue?, letter?, letterTime?, onClear?('routeCheck'|'routeSelect'), winDialogue?, loseDialogue?, ending?('A'|'B'|'EX'), build(g)`；`kind`: `mid` | `midboss` | `boss`。

## 存档（localStorage）

`STORAGE_KEYS`（`js/config.js`）是唯一 key 来源；所有写入走 `storage.js` 的 `writeStored` / `removeStored`：失败不抛、返回 `false`，并通过 `onStorageError` 通知（`main.js` 显示非阻塞「本地存档写入失败」提示）。

| Key | 内容 |
|-----|------|
| `gunwei_keys` | 键位 |
| `gunwei_hiscore` | 高分 |
| `gunwei_unlocked` | 进度记录（当前只写台账，无 UI 消费；Stage Select 不门禁） |
| `gunwei_difficulty` | 难度记录（已定义，当前无消费） |
| `gunwei_settings` | 音量、弹透明度、单击发射、移动端相对移动限速、移动端按键位置与尺寸、FPS 上限等 |
| `gunwei_ranking` | 排行榜（按难度 top10，与录像独立） |
| `gunwei_ranking_name` | 上次入榜昵称（3 字） |
| `gunwei_replays_index` | 录像索引（元数据；帧数据在 IndexedDB `owproject-replays`） |
| `gunwei_practice` | 练习模式上次选择（章节 id + 难度） |
| `gunwei_nomiss_progress` | Nomiss 模式章节进度（下一章 id） |
| `gunwei_letter_rate` | Letter 卡收取记录（成功收取/总尝试次数） |
| `gunwei_practice_best` | 仅真实练习完成时更新各章最佳（得分 + 是否 NMNB）；本地或导入的练习录像回放只读，不改变已有记录 |

关键进度键（`gunwei_unlocked` / `gunwei_nomiss_progress`）的读取与备份轮换共用字段校验：主键写成功后才把有效旧快照轮换到 `<key>_bak`，主键写失败保留原备份；主键损坏时回落有效备份；清除尝试删除两键并汇总失败状态。

录像写入和删除以 IndexedDB **事务完成**为准，不把请求成功当成落盘。保存状态和提示只属于发起对局。帧库与索引分属两种存储，不提供跨库原子事务。

排行榜读取逐行隔离坏数据；预览和提交按得分降序、同分按时间升序计算前十，同分同时间保留原有顺序。结局退出补交失败时保留待存成绩，允许重试，放弃必须另行确认。

## 版本号与发版

| 字段 | 含义 |
|------|------|
| `VERSION` | 构建号（自然数，pre-commit +1） |
| `VERSION_NAME` | 展示语义段（以 `js/version.js` 为准） |
| `DEPLOY_GIT_HASH` | 仓库恒 `''`；CF 构建注入 |
| `VERSION_LABEL` | 有 hash → `v{NAME}.{hash}`，否则 `v{NAME}` |

- CF：**Build** `npm run pages:build`；**Output** 留空或 `.`（不要 `/`）（Dashboard 外部配置，以部署平台为准）。
- 普通提交时 `js/version.js` 必须存在于索引且没有未暂存差异，否则 hook 在升版前拒绝。营销升版只改 `VERSION_NAME`；勿手改 `VERSION`；勿提交带真实 hash 的 `js/git-hash.js`。
- 本地预览 hash：`npm run inject-hash`，预览完 `git checkout -- js/git-hash.js`。
- Tag 建议 `v` + `VERSION_NAME`；合入 `main` 只走 PR（见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)）。

## 代码约定

1. 平衡数值优先 `config.js` 的 `BALANCE` / `DIFFICULTIES`，不在战斗逻辑散落魔法数。
2. 新章节：`js/stages/` 对应面 + `stages/index.js` 的 `buildChapterList` 聚合；出弹复用 `patterns.js`，道中使用 `installMidWave` / StageContext `installWave`。`waveFn(dt)` 显式返回是否刷怪耗尽，纯辅压始终 false；章内计时与相位归 `build` 闭包，不在主循环维护章节专用字段。所有 `dialogue` 键必须存在。
3. 新对话：`dialogue.js` + `SPEAKER_COLORS`；键位/设置默认值在 `config.js` 的 `DEFAULT_KEYS` / `DEFAULT_SETTINGS`。
4. 新背景 mode：`bgModes.js` 登记路径，场景实现见 [level-backgrounds.md](./level-backgrounds.md)。
5. ES modules，无打包器；勿引入框架或运行时 npm 依赖，除非用户明确要求。
6. UI/剧情中文；标识符英文。
7. 勿运行时改 playfield 的 `width`/`height`。
8. Stage Select 保持全开放。
