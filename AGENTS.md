# AGENTS.md — OWProject

> **贡献流程与红线**见 [`CONTRIBUTING.md`](./CONTRIBUTING.md)。  
> **禁止直推 `main`**：一律功能分支 + **Pull Request**（详见 CONTRIBUTING §0）。  
> 改造队列见 [`docs/refactor-queue.md`](./docs/refactor-queue.md)，文档索引与任务状态见 [`docs/README.md`](./docs/README.md)。玩家可见玩法说明以游戏内 Manual 为准（`js/config.js` 的 `MANUAL_CHAPTERS`）。

东方风弹幕 STG（纯前端 H5）。OTTOWiki / 维基梗二次创作；逻辑坐标系固定 **450×600**。

**权威**：可运行代码（`js/` 等）+ 本文件。`README.md` 只放项目简介/运行/授权与文档入口。

## 文档对齐（必读）

改代码时**同步**更新本文件；玩家可见说明改游戏内 Manual（`MANUAL_CHAPTERS`），`README.md` 只在项目简介/运行/授权变化时更新。不要只改实现留文档。

**文档信息红线**：除 `docs/` 外，文档不得提供仅依赖提交者本机才能成立的信息（本机路径、环境变量、MCP/工具配置、本地证据/参考图目录、个人 worktree 等）；这类内容只放 `docs/` 内（优先 [`docs/local-environment.md`](./docs/local-environment.md)）并标 ⚠️。

| 何时必须改文档 | 示例 |
|----------------|------|
| 新增/删除/重命名模块或目录 | 拆文件、抽 pool、新 `js/foo.js` |
| 改 `Game.state` / mode / 菜单入口 | `stageTransit`、`extra`、主菜单按钮 |
| 改平衡/流程契约 | `BALANCE` 阈值、章节 id 区间、路线条件 |
| 改存档 key / 设置项 / 发版流程 | `STORAGE_KEYS`、hooks、CF 构建 |
| 改测试入口或 CI 约定 | `test/cases*.js`、`.github/workflows/test.yml`（job **Test** / **E2E**） |

**给 Agent 的提示词（改完代码后执行）**：

```
对照本次 diff，检查 AGENTS.md / README.md / CONTRIBUTING.md 是否仍准确：
1. 目录树与模块职责是否列了新路径、删了死路径
2. 状态机 / mode / 难度 / 菜单是否与 index.html + js 一致
3. 数值与流程是否仍写死了已变更的常量（应写「见 config.js」或改成现值）
4. 常见任务速查表的「主要文件」是否指向现实现
5. 贡献红线/流程若有变，同步 CONTRIBUTING.md
有漂移则就地改文档；不要另开「以后再写」的 TODO。不相关的长篇历史说明可删，保持文档可扫读。
```

冲突时以**代码**为准，并立刻把文档改到与代码一致。

---

## 运行

必须通过本地 HTTP 打开（ES Module + Three.js CDN），不要双击 `index.html`。

```bash
npx --yes serve .
# 或
python -m http.server 8080
```

无打包步骤、无 npm 运行时依赖（测试用 devDependency `@playwright/test` 仅本地/CI e2e，不进浏览器产物）。改 JS/CSS/HTML 后刷新即可。部署短哈希注入见下文「版本号」。

### 首次克隆 / 新电脑（Git hooks）

```bash
npm run hooks:install
```

- 设置 `core.hooksPath=.githooks`（本机配置，**每个工作副本跑一次**）
- 每次普通 `git commit`：pre-commit 将 `js/version.js` 的 **`VERSION` +1** 并入**同一次**提交
- 跳过：`git commit --no-verify`
- 不自动 +1：`amend` / `rebase` / `merge` / `cherry-pick` / `revert` 过程中
- `amend` 由 pre-commit 读父进程命令行（`/proc` 或 `ps`）识别；两者都不可用时按普通提交 +1

### Debug（自测）

```js
owDebug()                 // 开面板
owDebug(false)            // 关
owDebug.help()
owDebug.set({ invincible: true, lockLives: true, lockBombs: true, timeScale: 3, skipDialogue: true })
owDebug.softJump(129)     // 软跳章节 id（EX 起 id）
owDebug.showcase()        // 弹种调试台：9 种弹陈列 + 真实判定可视化（调试章节 9001）
owDebug.hitstop(0.5)      // 强制停帧（回归自测，≤1s）
owDebug.kill()            // 清敌+清弹+本章成功
```

- 热键：`F8` 面板、`F9` 循环加速
- 实现：`js/debug.js` + Tweakpane（首次开启才加载 CDN；不写 localStorage）；弹种调试台实现见 `js/debugBullets.js`
- 调试入口（URL）：`?bulletdebug=1` 直接进入弹种调试台；`?bulletart=0` 强制旧程序化弹幕外观（与原版对照截图用）；`?bulletartdir=<dir>` 覆盖弹幕贴图目录（只用于本地预览素材）

### 测试

```bash
npm test              # 优先 bun test；无 bun 退 node（语法 + 单元/冒烟）
npm run test:unit
npm run test:syntax
npm run test:bun       # 强制 bun test（入口 test/run-bun.test.mjs）
npm run test:e2e       # Playwright e2e（playwright.config.mjs + test/e2e/*.spec.js）
# 浏览器：serve 后打开 /test/
```

- 分发：`test/run-tests.mjs` — 有 bun 跑 `bun test`，否则 node `check-syntax` + `run-node`

- CLI：`test/check-syntax.mjs`（`node --check` 覆盖 `js/` `test/` `functions/` `tools/`，并校验相对 import 目标文件存在）+ `test/run-node.mjs`（`assert.js` 桥接 `node:test`）；bun 下用 `test/run-bun.test.mjs` 包装（bun 要求文件名含 `.test`，`node:test` 只能在 runner 内调）；入口 `test/run-tests.mjs` 负责 bun/node 分发
- 浏览器：`test/index.html` → `run.js` + `cases.js`；页面同时读取 `test-results/e2e.json` 展示 Playwright 结果（`test/e2e-results.js`）
- E2E：`playwright.config.mjs` + `test/e2e/*.spec.js`（boot/smoke/menu/game/hud/touch/mobile-landscape/replay/settings/ranking-nomiss/loading-petals）；本地先 `npx playwright install chromium`；脚本自带 webServer，复用 3000 端口已有 serve；JSON reporter 写 `test-results/e2e.json`，`/test/` 页面读取展示
- E2E 启动助手只在可恢复资源失败时点击真实「继续进入」，仍等待初始化与菜单入场完成；核心程序失败直接报告加载状态。`boot.spec.js` 覆盖这两个分支。
- 分文件：`cases-config|patterns|collision|feedback|pools|stages|boss-dps|storage-spawn|letterrate|runstats|continue|assets|ranking|replay|three|nomiss|smoke|load|loadanim|edges|golden|bg-rng|bg-easing|bg-schema|bg3d|menu-repeat|services|functions|syntax|mobile|audio|perf-draw.js` + `mockGame.js`（共 32 个用例模块，以 `test/cases.js` 为准）
- CLI 不 import Three；`cases-load.js` 仅浏览器动态 import 主模块；`cases-functions.js` / `cases-syntax.js` 仅 Node（浏览器不加载 `functions/` 与 `check-syntax.mjs`）
- CI：`.github/workflows/test.yml` — 两个 job：`Test`（`npm test` 逻辑，每个 PR 都跑）+ `E2E`（`npm ci` + Playwright Chromium + 上传 `test-results` Artifact）。`E2E` 每次 PR 都真实跑浏览器测试：普通 PR 跑必过子集（`boot` + `game` 冒烟，约数分钟）；给 PR 加 `run-e2e` 标签或 `workflow_dispatch` 跑全量（14–16 分钟）
- **合并门禁**（ruleset `protect-main`）：required checks = **`Test`**（逻辑）+ **`E2E`**（Playwright）+ **`CodeRabbit`**。逻辑加测进 `Test` job；E2E 必过子集随每个 PR 跑，全量由最终集成 PR 的 `run-e2e` 标签（或 dispatch）跑一次

---

## 目录（要点）

```
LICENSE                # GPL-3.0-or-later（代码）
CONTRIBUTING.md        # 贡献流程与红线
AGENTS.md / README.md
index.html
css/style.css
playwright.config.mjs
.github/workflows/test.yml  # CI：Test + E2E 两个 job
.githooks/             # pre-commit：VERSION+1（npm run hooks:install）
js/
  main.js              # 组装 Input / Audio / Background / Game / UI
  loadingPetals.js     # 加载落花：局部 CSS transform + 进度→playbackRate
  config.js            # LOGICAL_*、BALANCE、DIFFICULTIES、Unstable、说明书
  version.js / git-hash.js
  game.js              # Game 门面：主循环、spawn API、状态字段
  gameDraw.js / gameOverlay.js / gameCombat.js / combatEdges.js / chapterFlow.js / chapterEnd.js / hud.js
  runStats.js          # 对局统计纯格式化（formatRunTime / formatRunStats）
  collision.js / patterns.js / entities.js / spawnScale.js
  draw/                # drawUtils + bulletArt（写实弹幕贴图合成）+ bulletDraw / enemyDraw / playerDraw / itemDraw（index 聚合）
  stages/              # index 聚合；s1–s3、patrol、a4–a6/、b4–b6/、ex_van/ex_mid/ex_mid_0_31/ex_mid_32_61/ex_shared；_shared + stageContext + archetypes
  ui.js / menuNav.js / menuRepeat.js / settingsForm.js / startMode.js / chapterLabel.js
  historyScreen.js / historyVersions.js
  ranking.js / rankingScreen.js / scoreRanking.js / replay.js / replayCodec.js / replayStore.js / replayScreen.js / rng.js
  input.js / audio.js / storage.js / debug.js
  debugBullets.js      # 弹种调试台（仅调试章节 9001，不进正常关卡列表）
  backgrounds.js       # re-export → backgrounds/*
  backgrounds/         # 左侧 Three 印象场景（StageBackground、builders、scenes、textTexture、threeLoader、easing）
  bg3d/                # 版面 3D 深入舞台：kit（Billboard/3D 部件）、stage3d（WebGL 渲染/后处理）、cameraDirectors（每关独立镜头导演）、scenes/<stage>
  bg/                  # 版面 2D 绘卷兜底：schema/materials/particles/atoms/renderer/scenes/backdrops
  bgModes.js / playfieldBg.js
  sprites.js / assets.js
  pool.js              # 泛型对象池（bullet/item/particle 共用）
  bulletPool.js / itemPool.js / particlePool.js
  dialogue.js
test/                  # CLI 测试零第三方（npm test）；test/e2e/ = Playwright e2e；e2e-results.js = /test 页展示 e2e 结果
assets/                # bg portraits sprites ui bullets sfx/*.flac + bgm/*.ogg；NOTICE.md = 素材授权说明
tools/                 # inject-deploy-hash、install-git-hooks、bump-build-version、gen-chapter-hashes、to-avif、bg-assets、bullet-assets（弹幕贴图源素材/许可证证据/处理脚本）、sfx-assets（界面音效合成 + 纯 Python WAV→FLAC 生成）
functions/api/         # CF Pages Functions（History 等）
docs/                  # 文档索引 README.md、任务队列、archive/（非运行时）
```

兼容 re-export：`stages/a4_menbailiang.js` 等 → 对应 `a4/`… 子目录，新增内容改子目录。

**授权**：代码 GPL-3.0-or-later（见 `LICENSE`）。BGM 为东方 Project **原作游戏音乐**（版权归上海爱丽丝幻乐团）、立绘/背景为 AI 生成及公有领域／CC0 博物馆开放素材加工的同人素材，均**不随代码 GPL 授权**，来源与合规提示见 `assets/NOTICE.md`；本作遵循官方《東方Projectの二次創作ガイドライン》（2024-05-31 更新）。

---

## 架构

### 坐标系（硬约束）

- `LOGICAL_W=450`, `LOGICAL_H=600`（`config.js`）
- `<canvas id="playfield" width="450" height="600">` **禁止**运行时改 `width`/`height`
- 触屏：`client * (canvas.width / rect.width)` → 逻辑坐标（`.playfield-wrap` 恒按 450:600 等比内嵌，画布 CSS 盒与逻辑坐标同比，映射才精确）
- **移动端页面视口缩放 0.5 是硬约束**：`index.html` 的 viewport 使用 `initial-scale=0.5, maximum-scale=0.5, user-scalable=no`，不得改回 1；它与触控位移系数 `TOUCH_DRAG_SCALE` 是两件事。
- **移动端仅横屏**：竖屏显示全屏旋转引导（`#rotate-gate`），进行中的对局先暂停，不提供竖屏战斗版面。横屏中央版面优先利用可用宽高，右侧 HUD 固定完整显示、不内部滚动；低速/Item/Bomb/暂停操作条位于 HUD 下方，不占用版面；横屏 ≤1100px 固定两区（版面 + HUD），仅在 `min-width:1101px` 桌面宽屏恢复三栏。0.5 视口使 CSS 尺寸翻倍后，宽屏触屏（`pointer: coarse` + `min-aspect-ratio: 2/1`）保留三栏/左侧标题，但启用紧凑 HUD，避免右栏底部被裁切。移动端版面向下预留 24px 给 ENEMY 标记，避免 `.game-layout` 的 overflow 裁掉版面下标。
- 触屏选择屏（模式/难度/自机）：coarse pointer 下采用两段式，轻点未选项只切换焦点，再点选中项确认；左上角固定返回键，保证所有难度/模式可触达。
- 触屏移动事件面是 `#screen-game` 全屏（按钮、叠加层、面板控件除外）；相对按下点的拖动 ×0.5 生成绝对目标，自机按住时按桌面同速平滑追平（保留拖动距离），抬手/取消/失焦立即停止；无死区、方向连续，不做 8 向离散映射。`TOUCH_DRAG_SCALE=0.5` 是**硬约束**，不得改动。默认与桌面同速，设置可关闭；关闭后触屏直接跟到目标位置，并写入本局作弊标记，回放/排行显示。
- 版面画布无 CSS 边框，装饰由外围容器承载；Letter 卡是版面内右上角叠加层，不占用版面布局；Boss 标记仍贴底边。
- `input.js` 跟踪首个触点；松开、取消及失焦释放移动/射击/触屏低速，取消或拖动不产生轻点。Item/Bomb/Pause 采用单次指针动作；触屏低速键按住/释放成对处理。
- HUD 详情使用原生 `details.open`，横屏始终展开并完整显示；不依赖 `::details-content` 才显示低频信息。
- 菜单导航按住方向键由 `config.MENU_REPEAT`（350ms 首延迟 / 80ms 间隔）驱动，与系统键盘连发无关；确认/返回/删除始终边沿触发，设置屏左右调值不自动重复。
- 战斗 UI 精修：th14/th18 为主视觉参考，梦无垠仅辅助。版面是首要视觉主体，外围题字、资源符号和多色装饰服务战斗；网页设计技能的卡片/控件模板不直接套用。正式数据与输入契约不因风格改动而变化，功能验证和用户视觉认可分别报告。

### 模块职责

| 模块 | 做什么 | 别在这里做 |
|------|--------|------------|
| `config.js` | 数值、难度、文案常量 | 游戏逻辑 |
| `loadingPetals.js` | 加载落花纯函数 + 局部 CSS 动画控制器 | 游戏逻辑 / 资源预载 |
| `game.js` | 门面、主循环、`spawnEnemy`/`spawnBullet` | 弹幕公式、章流程细节 |
| `chapterFlow.js` | 章开/结、对话、路线、结局、面过渡 | 逐帧弹幕 |
| `gameCombat.js` | 战斗帧、Bomb/Miss、得分、道具、collision 消费 | 对话/路线 |
| `combatEdges.js` | 停帧期 X/C 边沿缓冲（capture/consume/clear） | 战斗推进 / 输入事件绑定 |
| `chapterEnd.js` | 章结束条件纯函数 | 改 game 状态 |
| `runStats.js` | 对局统计纯格式化（用时/统计行） | 改 game 状态 |
| `menuRepeat.js` | 菜单按住重复调度（首延迟/间隔，计时器可注入） | 菜单业务/游戏逻辑 |
| `chapterLabel.js` | 章节展示标签（`Stage N`）纯函数，不读 DOM | 章流程 / UI |
| `collision.js` | 碰撞几何；`runCollisions` 返回事件 | 得分/掉落/SFX |
| `stages/*` | 章节定义 + 刷怪 | 全局状态机 |
| `stages/archetypes.js` | 道中敌机原型表 + `spawnArch` 开火脚本 | 章流程 / 通用弹幕公式 |
| `patterns.js` | 弹幕工具 | UI / 存档 |
| `entities.js` | 实体 update（含判定半径 `hitR`） | 绘制（在 `draw/`） |
| `draw/bulletArt.js` | 写实弹幕贴图：preload、`assets/bullets/*.avif` 按弹色合成运行时 sprite（halo×色 → body×色 → seal → hi screen）、laser strip；缓存；`?bulletart=0` 回退旧程序化 | 弹幕运动 / 判定 / 关卡数据 |
| `debugBullets.js` | 弹种调试台：运行时章节 9001、9 种弹静态陈列、按 `collision.js` 同源几何画真实判定 | 正常关卡列表 / 玩家可见流程 |
| `pool.js` | 泛型对象池（bullet/item/particle 共用 `acquire`/`release`/`releaseList`/`purgeDead`） | 实体语义 |
| `spawnScale.js` | 敌机/敌弹难度缩放 | 关卡编排 |
| `ui.js` + `settingsForm.js` | 菜单 / 设置表单 | 碰撞得分 |
| `bg3d/stage3d.js` | 版面主背景：450×600 WebGL 舞台；应用**每关独立镜头导演**（`cameraDirectors.js`）、HDR 后处理、场景过渡、雾/粒子；Three/WebGL 失败时由工厂回退 2D | 章节流程 / 弹幕 |
| `bg3d/cameraDirectors.js` | 21 mode 的独立镜头导演（变速/转向/升降/横移/环绕/停顿/倾斜/步进自由组合），确定性、不进玩法随机流 | 渲染管线 / 场景几何 |
| `bg3d/kit.js` | 3D 部件与 Billboard：绘卷裁片/材质、鸟居/宝塔/方尖碑/棘轮/摩天轮/灯笼/格栅/眼/宝瓶/门/地面/粒子 | 场景叙事编排 |
| `bg3d/scenes/*` | 每 stage 的 3D builder（mid/boss，超现实构图）+ 通用氛围 `_atmo.js` | 全局状态机 |
| `bg/renderer.js` | 2D 绘卷兜底渲染（静态层烘缓存 + 动画层 + 粒子 + fx），`PlayfieldBackground` 复用 | 3D 主路径 / 章流程 |
| `bg/scenes/*` | 2D 兜底场景数据（与 3D 同 brief；不再投入新美术） | 3D 场景实现 |
| `bgModes.js` | stageKey→mode 唯一登记；`PLAYFIELD_BG_TEX`（scene plate）/`STAGE_BACKDROP`（外围底材）路径 | 几何绘制 / 文件路径 |
| `bg/backdrops.js` | 外围 `.stage-bg` 每面底材切换（淡入、失败保持 battle-print 兜底） | 版面 Canvas |
| `backgrounds/*` | 左侧共享舞台 Three 印象场景（`#bg3d`，低透明度；版面 3D 启用时不渲染） | 版面 Canvas / 新背景 |
| `rng.js` | 种子 PRNG（mulberry32）+ `withSeededRng` | 业务逻辑 |
| `ranking.js` | 排行榜纯函数 + localStorage（按难度 top10） | UI / 录像 |
| `rankingScreen.js` | 排行榜屏（难度切换 + 列表） | 游戏逻辑 |
| `scoreRanking.js` | 成绩排行结算弹层（入榜时名次高亮 + 机签 + 保存/取消） | 游戏逻辑 |
| `replay.js` | 录像：RLE 编解码、回放游标、虚拟输入；v1 旧格式为冻结分支 | 存档 I/O |
| `replayCodec.js` | 录像每帧紧凑输入（掩码 + flags + 可选触摸坐标） | 回放状态机 |
| `replayStore.js` | 录像帧数据 IndexedDB + localStorage 索引 | 游戏逻辑 |
| `replayScreen.js` | 录像列表屏（播放/删除/导出/导入） | 游戏逻辑 |
| `historyScreen.js` | History 屏（部署版本列表 UI） | 游戏逻辑 |
| `historyVersions.js` | History 数据拉取/格式化（`/api/versions`） | 游戏逻辑 |

出怪/出弹须走 **`game.spawnEnemy` / `game.spawnBullet`**，勿直接 push `enemies` / `playerBullets` / `enemyBullets`（后两者为权威分表）。

### 状态与模式

**`Game.state`**：`playing` | `dialogue` | `routeSelect` | `stageTransit` | `gameover`  
暂停：`paused` 标志（不是 state）。结局演出用 `endingCinematic` 标志，state 进入 `gameover`。

**主菜单**：`ui.js` 编排 `menu`/`exit` 等 UI 屏幕，不属于 `Game.state`。首次及返回菜单重播可跳过的分层入场，跳过输入只结束演出；保留最后入口。`prefers-reduced-motion` 直接呈现。`main.js` 等初始化完成才移除加载层；资源失败提供重新加载或可用的继续路径，核心程序失败仅重新加载。开屏为满幅暗色幻想底 + 中央黑带 + 右下真实进度角；落花只在右下加载角的局部盒内跟随真实进度调速，恢复态暂停，减少动态效果时静态呈现；可恢复失败改为黑带下的暗色状态面板，窄屏按钮保持 44px 命中区。游戏首帧启动失败会停止已初始化的游戏并恢复真实来源页。新主菜单人物为明确占位（纸面剪影 + 「立绘占位」朱签）。
标题为逐字DOM排版：五字大小／上下错位，「棍維」与「何意味」异色，完整可访问名称与日文字形优先不变。主菜单底材为 `assets/bg/menu-washi.avif`（尾形光琳《Chrysanthemums by a Stream》CC0 博物馆素材处理，来源与加工见 `assets/NOTICE.md`）；十项导航统一左对齐，仅以分组发丝线与留白分层，选中项为朱红文字 + 金笔锋下划线 + 菱形朱印，不再逐组缩进。

**`Game.mode`**：`story` | `practice` | `stage` | `extra` | `nomiss`
（Stage Select 进 EX / 主菜单 Extra Start → `extra`；策略见 `startMode.js`。
`nomiss` 无伤模式：**入口 = Start Game 后先选普通模式 / Nomiss，再选难度与自机**；有 `gunwei_nomiss_progress` 时从保存的下一章续接，无进度从第1章开始。被弹自动重开当前章、资源回滚到进章状态（不扣残机）、禁录像、进度持久化、仅暂停结算或结局结算，不入榜。）

**练习模式**：难度用内联标签选择（`DIFFICULTIES`），关卡用标签单选（11 组，按 `stageSelectEntries` 分组）、章节列表只显示当前关卡的章节（`practiceChapterGroups`，替代原生 select）；记住上次选择（`gunwei_practice`）；不经难度页，直接选自机。

**录像回放**：`Game.replaying` 标志（不是 `mode`/`state`）。回放复用同一状态机，输入来自录像快照、随机数来自录像头种子；回放期间跳过暂停/叠加层。

**录像格式**：`REPLAY_VERSION=2`，每帧为紧凑数组 `[steps, downMask, pressMask, flags, ...触摸坐标]`（见 `replayCodec.js`）；flags 位 8=触屏低速、位 9=本帧移动端限速，旧帧缺位按 false（旧绝对目标按旧语义回放）。触屏相对拖动以既有 `v` 绝对目标记录；抬手后 `virtualMove` 清空，回放按原目标/限速语义行走，不新增帧字段。`REPLAY_LEGACY_VERSIONS=[1]` 只保留冻结的旧格式读取/播放分支，**不维护**（不加字段、不修旧格式缺陷）。录像头携带 `mobileSpeedLimit` 与 `cheat`；`endState.letters` 携带本局 Letter 记录（章节、尝试/收取、最佳用时），列表行显示 `Letter x/y`。关闭限速并实际触屏拖动的对局在录像与排行榜标「作弊」。导入/播放前校验录像契约：`playerId` ∈ `PLAYER_DEFS`、`difficultyId` ∈ `DIFFICULTIES`、`mode` 合法、`startChapter` 为正整数，每帧 `steps≥1`、RLE `count≥1` 且不超过上限；坏文件在录像屏报错，不进入回放。

### 章节流

1. 前三面：章节 id **1–22**
2. 3 面后：|倾向| ≥ `BALANCE.tendencyThreshold`（**70**）进 A/B；否则巡查 **23–24**
3. 拦截胜 → `routeSelect` 手选 A/B
4. A 线（门百梁 → 对手 → 一美个）/ B 线（赌人 → 棍电 → 拉斯特）→ 对应结局；**EX** 自 id **129**
5. 每面多 mid + midboss + 多 Letter（中立拦截 23–24 例外：仅 2 个 Letter Boss，无道中）；以 `js/stages/` 为准

章节字段：`id, name, stage, stageKey, kind, music, bg, duration?, unstable?, dialogue?, letter?, letterTime?, onClear?('routeCheck'|'routeSelect'), winDialogue?, loseDialogue?, ending?('A'|'B'|'EX'), build(g)`  
`kind`: `mid` | `midboss` | `boss`

### 核心机制

- 章节 Perfect × `BALANCE.chapterPerfectMul`（1.05）；超时失败不发
- 擦弹 → edit（Boss/midboss 战 ×`BALANCE.editPerGrazeBossMul`=2；bossRef 死亡即回落）；满 100 按 Item → 半径 `editClearRadius`（150）消弹
- 场上道具上限：`BALANCE.itemLiveCap`（480，超出后新道具静默丢弃）；消弹掉道具按 `BALANCE.clearDropEvery`（3）：每 3 颗被消的弹掉 1 个，得分仍每颗结算
- 决死窗：`BALANCE.deathBombWindow`
- 屏外剔除：子弹出生 0.08s 宽限；速度仍指向场内时保留（回场弹/雨弹第一帧不消失）
- Unstable：道中 `unstable: true` 抽 `UNSTABLE_POOL`
- Combo：击破连击，3s 窗口（`BALANCE.combo.window`），每连击 +1% 分数（`BALANCE.combo.perPercent`），只乘实时得分、不计入 baseScore；版面内显示连击数、倍率、剩余窗口秒数与进度条，HUD 同步主读数
- 排行榜条目记录 `duration`（秒）与 `furthestChapterId`（本局最远章，`startChapter` 维护）；`stageReached` 由章节数据生成，不再读 DOM。榜单桌面显示日期与「用时 mm:ss」，窄屏隐藏玩家/路线/日期，保留分数与用时。`cheat` 为 true 时显示「作弊」徽标。
- 续关：每次 Game Over 先过成绩排行；还有续关次数（`BALANCE.continue.max`=2，练习除外）时结算可选继续，续关后残机/Bomb=2（`BALANCE.continue.lives/bombs`）、**分数清零**（hiscore 保留），排行榜标「续」，续关后不再录制录像
- 默认 **4 残 4B**；Stage Select **不锁关**
- Nomiss：`miss()` 被 `nomissRestart` 劫持——不扣残机不 Game Over，回滚分数/资源到进章时状态（`_nomissSnapshot`，该次尝试作废，hiscore 保留）+ BGM 回带（`audio.seekMusic`），重开当前章；**生命道具禁用**（`spawnItem`/`collectItem` 拦截）；进度存 `gunwei_nomiss_progress`

### 自机 / 难度

- `yinquan` 饮泉思源、`shama` 誓约沙玛（机制同；5 面对手随自机）
- 常规：`easy` / `normal` / `hard` / `lunatic`（中文：这么菜啊 / 白银 / S6第一个王者 / 职业选手）
- **Extra 专用**：`DIFFICULTIES.extra`（参数同 lunatic，文案独立）；仅 Extra Start / EX 路径
- 难度只缩 `bulletSpeed` / `fireInterval` / `spawnMul` / `bulletCount` / `grazeMul` / `scoreMul`；资源（Extend/掉落）见 `BALANCE.resource`，敌血写在 `js/stages/*` 章节数据、由 `spawnScale.applyEnemyDifficulty` 缩放（当前全难度 `enemyHpMul=1`）

### 音频 / 视觉

- OGG：`assets/bgm/` + `AUDIO_FILE_MAP` / `trackForStage`（`audio.js`）
- 音效：`assets/sfx/*.flac`（10 个：确认/取消/选择/暂停/擦弹/自机弹 A·B/敌弹 A·B·C），UI 四音由 `tools/sfx-assets/build-sfx.py` 以 Python + numpy/scipy（仅生成期依赖）做物理模态/FDN/感知目标反解合成，战斗六音由 `tools/sfx-assets/from-th20-refs.py` 从 TH20 原作 SE 裁剪/重采样/立体声化/电平归一加工（参考 WAV 不随仓库分发，版权与授权见 `assets/NOTICE.md`）；两者均 → 内存 WAV → 内置纯 Python FLAC 转码（48 kHz/2ch，mono 兼容；运行时零 JS 依赖；真峰值按 BS.1770-5 逐声道校验）；`audio.js` 的 SFX 总线 `sfxGain=0.9`（旧 0.4，约 +7 dB），`SFX_FILE_MAP` 启动预解码，`sfx('shot')` 轮换 A/B，`enemyShot(type)` 按弹种分档并 110 ms 节流（`game.spawnBullet` 调用），擦弹沿用 45 ms 节流；bomb/hit/dead 等仍为 WebAudio 实时合成。暂停音旋律使用「114514」主题动机（1 1 4 5 1 4）；声学依据/规格/自检见 `tools/sfx-assets/README.md`。
- 共享纸墨／Three 背景，左侧只含标题装饰，中间 Canvas 版面，右侧 HUD 与触控。
- `hud.js` 消费真实状态并按变化更新：Lives/Bomb 最多 8 个资源格，完整数量及超出部分另显；Edit 为真实 0–100 进度。Combo 同时有版面内连击/剩余窗口与 HUD 主读数；前三面底部绘制 A/B 倾向条。难度与 Replay/Nomiss/Practice/Stage 标识分开。分数显示滚动缓动（`stepScoreRoll`），仅对局中；暂停时对齐真值，数据层始终用 `game.score`。
- **关卡版面背景 = 超写实 3D 深入舞台**（当前方向：超写实 × 超现实）：PBR 程序化材质 + 程序化 IBL + 实时阴影 + 体积光/雾墙/镜面水 + HDR 泛光与 ACES 色调后处理；`#playfield-bg3d` WebGL canvas 位于 2D 版面 canvas 之下；景物循环逼近/回收，混合云/雾/浪/草木/绘卷裁片 Billboard 与鸟居/宝塔/方尖碑/棘轮/摩天轮等真 3D 物体，超现实构图（倒置鸟居、浮空巨月/巨轮、悬浮画幅拼贴、数据门）。实现 `js/bg3d/`，场景数据 `js/bg3d/scenes/<stage>.js`；Three/WebGL 失败自动回退 2D 绘卷（`js/bg/`）。**`#playfield` 2D canvas 的 CSS 背景必须为 `transparent`**，否则会遮住下方 3D 层；低配/自测可用 `?bgscale=0.5~1`（内部渲染分辨率，CSS 仍铺满）、`?bgshadow=256~1024`、`?no3dleft=1`（跳过左侧不可见 WebGL 层）、`?bg2d=1`（强制 2D 兜底）、`?bgpost=0`（仅诊断，会改变观感），默认不影响美术效果。相机为**每关独立镜头导演 + 永续穿越**（`js/bg3d/cameraDirectors.js` + `stage3d`：21 mode 各一套变速/转向/升降/横移/环绕/倾斜/步进；导演节拍后继续低速巡航，不抵达/不驻留；景物越过镜头后回收到前方、ambient 层跟随，背景是不可达的永续世界而非「即将进入的门」）；转场有 3D 快照交叉淡化 + UI 底材双层淡入（`#stage-bg` / `#stage-bg-next`），减少动态效果时退化。设计/分面 brief 见 `docs/level-background-redesign.md`。
- 外围舞台底材：每面一张 `assets/bg/backdrop/<stage>.avif`（公有领域/CC0 藏品处理），由 `js/bg/backdrops.js` 淡入切换；加载失败保持 `battle-print.avif` 兜底。
- `StageBackground(canvas, { rand })` 仍是左侧 Three 印象场景（低透明度，版面 3D 启用时不渲染），装饰随机全走 `bg.__rand`，不消费玩法种子流。
- 立绘：仅 `PORTRAIT_PATHS` 有图才显示；否则隐藏（`PORTRAIT_HIDDEN_OK`）
- Boss：`DEDICATED_BOSS_BY_KIND`；占位 `PLACEHOLDER_BOSS_SPRITES`（`null`=几何）；未知 kind **禁止**默认爱丽丝脸。环形血条显示值按逻辑帧缓动（掉血即时、回血/换阶段平滑），仅影响绘制。

### 存档（localStorage）

| Key | 内容 |
|-----|------|
| `gunwei_keys` | 键位 |
| `gunwei_hiscore` | 高分 |
| `gunwei_unlocked` | 进度记录（当前只写台账，无 UI 消费；Stage Select **不门禁**） |
| `gunwei_settings` | 音量、弹透明度、单击发射、移动端相对移动限速、FPS 上限等 |
| `gunwei_ranking` | 排行榜（按难度 top10，与录像独立） |
| `gunwei_ranking_name` | 上次入榜昵称（3 字） |
| `gunwei_replays_index` | 录像索引（元数据；帧数据在 IndexedDB `owproject-replays`） |
| `gunwei_practice` | 练习模式上次选择（章节 id + 难度） |
| `gunwei_nomiss_progress` | Nomiss 模式章节进度（下一章 id） |
| `gunwei_letter_rate` | Letter 卡收取记录（成功收取/总尝试次数） |
| `gunwei_practice_best` | 练习模式各章最佳（得分 + 是否 NMNB） |

- 所有写入走 `storage.js` 的 `writeStored` / `removeStored`：失败不抛、返回 `false`，并通过 `onStorageError` 通知；`main.js` 显示非阻塞「本地存档写入失败」提示。
- 关键进度键（`gunwei_unlocked` / `gunwei_nomiss_progress`）写前备份到 `<key>_bak`，主键坏 JSON 时回落备份；清除进度时连备份一起删。

---

## 版本号与发版

| 字段 | 含义 |
|------|------|
| `VERSION` | 构建号（自然数，pre-commit +1） |
| `VERSION_NAME` | 展示语义段（以 `js/version.js` 为准，现值 `0.5.0`） |
| `DEPLOY_GIT_HASH` | 仓库恒 `''`；CF 构建注入 |
| `VERSION_LABEL` | 有 hash → `v{NAME}.{hash}`，否则 `v{NAME}` |

- CF：**Build** `npm run pages:build`；**Output** 留空或 `.`（不要 `/`）（Dashboard 外部配置，以部署平台为准）
- 营销升版只改 `VERSION_NAME`；勿手改 `VERSION`；勿提交带真实 hash 的 `git-hash.js`
- 本地预览 hash：`npm run inject-hash`，预览完 `git checkout -- js/git-hash.js`
- Tag：建议 `v` + `VERSION_NAME`
- **合入 `main` 只走 PR**（见 `CONTRIBUTING.md`）；分支上 commit 时 hook 仍会 `VERSION+1`
- 按独立目的进行原子化本地提交，便于逐项回退；每项改动验证后及时提交，避免将无关修复与功能混在同一提交。已有获认可但未提交的工作先保存为基线；本地提交不等于获准推送或合并。

---

## 改代码约定

1. 平衡数值优先 `config.js` 的 `BALANCE` / `DIFFICULTIES`。
2. 新章节：`js/stages/` 对应面 + `stages/index.js` 已聚合；出弹复用 `patterns.js`；道中可用 `installMidWave`；通用 aim 怪用 `spawnArch`。
3. 新对话：`dialogue.js` + `SPEAKER_COLORS`。
4. 新背景 mode：`bgModes.js` 登记路径 → `js/bg3d/scenes/<stage>.js` 写 3D builder（可直接复用 `kit.js` 部件与 `_atmo.js` 氛围）；2D 兜底场景在 `js/bg/scenes/`（与 3D 同 brief，一般无需同步新增）。左侧 Three 另走 `backgrounds/builders.js`。
5. ES modules，无打包器；勿引入框架，除非用户明确要求。
6. UI/剧情中文；标识符英文。
7. 勿运行时改 playfield 的 `width`/`height`。
8. Stage Select 保持全开放。
9. **文档与代码同步**（见文首「文档对齐」）。
10. **禁止直推 `main`**；走 PR 合并（见 `CONTRIBUTING.md`）。
11. **更改详情不要写在游戏内提示中**  
    版本说明、修复列表、开发备注、PR/commit 摘要等只写在 Git / 文档 / 发布说明里。  
    **禁止**塞进：章标题 banner、结算条、面间过渡诗、`MANUAL_CHAPTERS`、对话、flash 提示、HUD 常驻文案、暂停/结果 overlay 等玩家可见文案。

### 弹种

`dot` / `rice` / `talisman` / `medium` / `large` / `laser` 等；绘制半径与判定半径分离。

弹幕视觉走写实贴图：`js/draw/bulletArt.js` 把 `assets/bullets/` 下的灰度 body/hi 贴图按弹色合成（body×弹色 multiply、talisman 朱印不 tint、hi screen 高光、halo 写实散景），每帧每弹 1 次 `drawImage`；素材、许可证证据与可重跑处理脚本在 `tools/bullet-assets/`（来源/授权同步记录在 `assets/NOTICE.md`）。贴图未载入或 `?bulletart=0` 时回退旧程序化绘制；**视觉尺寸可大于判定半径**（判定以 `entities.js`/`collision.js` 为准）。

`rice`（米弹）**取消多色变种**：常态固定黑白/银白金属外观，强制不使用弹色 tint（擦弹紫光提示仍保留）；其余弹种继续按弹色 tint。

子弹运动修饰符（`spin` / `accel` / `gravity` / `homing`）可传 `tSpin` / `tAccel` / `tGravity` / `tHoming`（秒）；不传 = 永久，到期自动清除。

### 操作（默认）

方向/WASD 移动 · Shift 低速 · Z/X/C Shot/Bomb/Item · Esc 暂停 · 触屏全屏相对拖动（位移 ×0.5、平滑追平、抬手即停、低速仅由低速键触发）+ 触屏低速/Item/Bomb/暂停。

键位：重绑拒绝与其它动作冲突的键及菜单/移动保留键（方向键、WASD、Enter、Esc、Space），冲突时设置页提示行给出反馈；对局暂停中打开设置时不可改键（回到主菜单再改），改键保存后 `Input.reloadKeys()` 立即同步。录制中切换「单击发射」本局不生效（设置仍持久化、下一局生效），保证录像头 `shotToggleMode` 与全程帧语义一致；回放中不应用该设置。

### 常见任务

| 任务 | 主要文件 |
|------|----------|
| 调难度/手感 | `config.js` |
| 改某一章弹幕 | `js/stages/*` + `patterns.js` |
| 改弹幕贴图/材质 | `assets/bullets/*` + `tools/bullet-assets/`（fetch/build 脚本）+ `js/draw/bulletArt.js` + `assets/NOTICE.md` |
| 改 UI / 战斗音效（确认/取消/选择/暂停/擦弹/自机弹/敌弹） | `tools/sfx-assets/build-sfx.py`（UI 四音）+ `tools/sfx-assets/from-th20-refs.py`（战斗六音参考加工）+ `assets/sfx/*.flac` + `js/audio.js`（`SFX_FILE_MAP`）+ `js/menuNav.js` / `js/gameOverlay.js` + `assets/NOTICE.md` |
| 调试弹种与判定 | `js/debugBullets.js` + `?bulletdebug=1` / `owDebug.showcase()` |
| 改碰撞/Bomb/擦弹 | `collision.js` / `gameCombat.js` |
| 改菜单 | `ui.js` + `index.html` + `menuRepeat.js` + `css/style.css` |
| 改主菜单/设置/倾向条底材 | `css/style.css` + `assets/bg/*` / `assets/ui/tendency-plate.avif` + `js/gameDraw.js` + `assets/NOTICE.md` |
| 改次级界面（练习/回放/Manual/History/Ranking/Stage/Settings）布局与手感 | `css/style.css`（「次级界面」段）+ `index.html`（结构类名）+ `js/ui.js`（焦点） |
| 改设置/键位 | `settingsForm.js` / `ui.js` + `storage.js` + `config.js` |
| 改 BGM | `audio.js` |
| 改共享舞台 3D（左侧印象场景） | `backgrounds/*` + `bgModes.js` |
| 改关卡版面背景/场景 | `js/bg3d/scenes/*` + `js/bg3d/kit.js` + `js/bgModes.js` + `assets/bg/{scene,backdrop,mat}` + `docs/level-background-redesign.md` |
| 改 2D 兜底绘卷 | `js/bg/renderer.js` + `js/bg/scenes/*` + `js/bg/atoms.js` |
| 改立绘/精灵 | `assets.js` / `sprites.js` + `assets/` |
| 改排行榜 | `ranking.js` + `rankingScreen.js` + `scoreRanking.js` + `index.html` |
| 改录像/回放 | `replay.js` + `replayCodec.js` + `replayStore.js` + `replayScreen.js` + `game.js` + `rng.js` |
| 发版 | `VERSION_NAME` + hooks；CF `pages:build`；tag |
| 测试 | `npm test`（优先 bun，无 bun 退 node）、`npm run test:e2e`（Playwright）、`npm run test:bun` 或 `/test/` |

---

## Github

- 本机 GitHub 鉴权、MCP 与仓库 ruleset 状态属本地/外部配置，见 [`docs/local-environment.md`](./docs/local-environment.md)（⚠️）；本文不记录仅本机成立的信息。

## UI 截图对比与交付

- 每轮 UI 工作必须先由主代理亲自查看当前游戏截图与命名原作参考图，再根据实际差异写规划；不得先凭代码或文字印象设计。每次交付前主代理再次亲自并排对比实际游戏截图与原作截图，报告差距与实测边界。
- 美术实现：简单 SVG／CSS 达不到目标视觉效果时，一律使用图片资产（可生成或使用已有授权素材）；不要反复堆叠渐变、滤镜、随机 SVG 图形模拟复杂材质。图片负责材质、剪影与装饰，CSS 负责布局、响应式和交互状态；真实文字、读数与控件保持可访问 DOM。运行时图片按项目约定使用 AVIF，记录来源，并实拍验证裁切与可读性。
- 参考图与本地证据目录的路径见 [`docs/local-environment.md`](./docs/local-environment.md)（⚠️）；评审写出具体文件，不得用菜单构图证明战斗相似度。
- 在精确源 worktree 与 build hash 启动实际改动运行时，确认入口路由、active preview URL、可恢复加载失败后的真实 continue/recovery 流程和 ready 状态；再按 `1365x900`、`1264x625`、`844x390`、`667x375`、`568x320` 截图；`390x844` 只采集竖屏旋转引导，不再采集竖屏战斗 HUD。
- 每轮将实际 PNG 同时与命名参考图及改动前的 matched-state baseline 对照，逐项记录已匹配、观察到的差距和下一项改动；发现明显不相似就自动修订并重跑，不要求用户重新描述显而易见的缺口。
- 视觉证据与行为证据分开：截图只证明构图、色彩、纹理、字形、层级和可见状态；动画、时序、数据、输入、触控、恢复与素材身份必须通过真实运行路径验证。测试通过、PNG 存在或矩形检查单独都不能证明相似度或触控交互。
- 保持原生 canvas `450x600` 及现有数据/输入契约；比较实际 CSS canvas 的 x/y/width/height 与三分区、响应式几何相对基线，允许子像素误差，不要强行把 CSS 显示尺寸设为 `450x600`。
- 战斗当前视觉方向：以 TH14 战斗画面为主要参考，强化作品题字、主资源轮廓与连续印刷底材。外围使用 `assets/bg/battle-print.avif`（AI 生成，来源见 `assets/NOTICE.md`），由 `.game-backdrop` CSS 加载；不叠加旧 SVG 噪声或纹章。背景加载失败时使用深紫纯色底，不阻塞游戏。保留三分区、450×600 逻辑画布和真实数据；HUD 内部尺寸可按层级调整，但须实拍检查溢出、裁切和移动操作。视觉认可与运行验证分别记录，不自动提交或更新 PR。
- 将最终实际截图与对比报告留档到本地证据目录（路径见 [`docs/local-environment.md`](./docs/local-environment.md) ⚠️，不属于运行时产物），直到用户看过后再清理；交付时提供已验证的 active preview URL 与入口路由。
- 战斗 HUD 以当前视觉作为收尾基线：后续优先处理边界验证、回归与审查，不主动重开整体风格迭代；该基线不代表全部测试或 PR 合并已完成。
- 暂停与结果菜单位于画布左下，选项错落排列；`assets/ui/pause-vine.avif` 为透明生成藤蔓，轻摆装饰不参与命中。选中项短促抖动，减少动态效果时停用。主菜单、重试、结算、续关经统一输入入口进入二次确认，默认“否”，Esc/否恢复原选项；继续、设置、保存录像不二次确认。转场锁定重复输入，真实动作仅在选择“是”后执行。
- 暂停入场：遮罩模糊240ms、菜单位移淡入280ms；默认选中不抖动，仅切换选项时触发140ms小幅多方向抖动，最大平移2.2px。确认按钮中文“是／否”在上，英文“Yes Yes Yes／No No No”作为下方小字。减少动态效果时即时呈现。
- 解除暂停通过 Esc、继续按钮共用280ms退场：菜单淡出位移、遮罩恢复清晰后恢复游戏；减少动态效果时立即恢复。暂停菜单以当前样式为基线，改动走 PR。
- 结算主区直接读取实际得分、难度与章节；练习完成的 Perfect 标记从章结束结果传入，不解析显示正文。完整结算正文默认显示，无折叠控件；窄屏统计区保留68px阅读高度并可滚动，面板滚动保证操作可达。
- 难度选择采用斜向序列，`_highlightDiff` 更新各项相对焦点偏移，移动、渐隐及黑带旋转统一使用300ms `cubic-bezier(0.22, 1, 0.36, 1)`；选中项居中，减少动态效果时立即定位。独立底材为 `assets/bg/difficulty-cathedral.avif`，自机页复用同一底材；主菜单用独立纸墨底材 `assets/bg/menu-washi.avif`，设置页用暗色底材 `assets/bg/settings-ink.avif`，三者互不复用。各屏导航快捷键常驻提示已移除，Manual 操作说明与录像保存状态反馈保留。
- 难度焦点黑带是独立装饰层，中心不随选项平移，仅按Easy/Normal/Hard/Lunatic的−12°/−4°/+4°/+12°旋转；文字使用JS计算的带单位偏移沿斜线移动。导航集合只含真实难度；键盘返回仍走 X/Esc，触屏在左上角提供独立返回键（不计入难度导航集合）。
- EX 单项的黑带高度跟随实际文案换行高度，并上下各留12px；ResizeObserver忽略隐藏页的零高度，返回目标页active后同步测量再捕获转场终态，避免过渡带变细后回弹。常规四档维持既定黑带尺寸与旋转角度。
- 选择页转场采用独立三层：`#app` 下固定背景z0、唯一过渡黑带z1、两页透明内容z2；模式列表也明确为内容层，避免返回时被旧页背景遮挡。黑带外框只插值中心与宽高，内层独立rotate，目标角度在初始化时关闭CSS transition后测量。改变方向后采样当前computed几何并移向另一端点；generation防止旧动画取消时提前收尾。前进先360ms闪三次，闪烁期间可取消，减少动态效果时直接切换。自机使用两色SVG；模式支持上下／左右切换，Nomiss位于难度前。
- 选择转场允许连续导航：前进途中继续确认当前目标页选项，返回途中继续返回上一层；方向键作用于正在抵达的页面。反方向输入沿用已有重定向，按住重复事件不跨页。每次衔接采样当前内容与黑带的computed状态作为下一段首帧，旧页面内容随页面退出清理，不克隆为屏幕固定文字副本，不排队等待完成。确认闪烁期间再次确认结束闪烁并进入移动阶段；自机确认与game场景转场只触发一次。自机黑带仍跟随真实文字盒及ResizeObserver尺寸。
- 连续导航的瞬时首帧与页面静态端点分别保存：snapshot 只替换本次播放首帧，不覆盖 segment 的真实 start/end；反向时回到真实页面几何，避免难度黑带停在历史中间位置后跳回。
- 次级界面（练习 / 回放 / Manual / History / Ranking / Stage Select / Settings）统一为东方原作式无面板布局：满幅暗色底材、内容贴背景左下，不再使用居中的 `.th-panel` 盒子；文字/控件为白—灰—黑单色（白为默认，灰为次级信息，黑用于勾选/选中/悬浮的反白反馈）。设置页按「标签在左、控件在右」的双列行排列；列表（回放/History/Ranking）只用发丝线分行；Stage Select 为无卡片细线网格（底材复用 `difficulty-cathedral.avif`，其余复用 `settings-ink.avif`，仅改切图焦点）。交互统一 `--plain-ease` 阻尼缓动（行/按钮位移与反白过渡、界面入场轻微上浮），`prefers-reduced-motion` 直接呈现；触屏横屏（0.5 视口）整体放大一档字号与控件。样式集中在 `css/style.css` 末尾「次级界面」段，不改数据与输入契约。
- 主菜单 / 设置 / 倾向条底材：`assets/bg/menu-washi.avif`（尾形光琳《Chrysanthemums by a Stream》，Cleveland CC0）、`assets/bg/settings-ink.avif`（《God of Thunder (Raijin)》，Cleveland CC0）、`assets/ui/tendency-plate.avif`（尾形光琳《Rough Waves》，Met Public Domain）均由公有领域/CC0 博物馆开放素材裁切、混色与压暗后导出 AVIF，来源与加工见 `assets/NOTICE.md`；不含东方原作提取素材。背景 CSS 加载失败时回退纸色/深紫纯色，倾向条图片未就绪时回退纯色圆角板，均不阻塞游戏；底衬由 `js/gameDraw.js` 绘制，独立于冻结的旧版面主题表。
- 场景转场使用固定的实际目标背景及其计算后的覆盖层；四个面片复用原创 `assets/ui/scene-wipe-mask.avif` 合成 Alpha，素材为周期起伏前沿与实心下部的渐变纹理，不包含专用过渡背景。实现契约：面片恢复原脚本 3×12 比例，无额外尖头裁剪或宽度补偿；每片30帧，0/5/10/15帧错峰，以`t²`插值，各阶段750ms。图片在 UI 初始化时预载，转场不等待；未载入时同轨迹矩形后备保证可用。主页返回以`T-t`反向采样；选择页往返无hold／祈祷提示，只有进入game保留1500ms停留。`Game.start(opts,{deferLoop:true})`准备首帧后冻结计时，揭示完成才启动循环；减少动态效果直接切换。素材来源见`assets/NOTICE.md`；采样依据（⚠️ 本机 TH20 逆向）见 [`docs/local-environment.md`](./docs/local-environment.md)。