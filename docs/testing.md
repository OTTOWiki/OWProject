# 测试与调试（Testing）

> 状态：现行测试与 CI 约定（随代码更新）

范围：本地运行、Debug、自动测试、CI、手测与文档漂移复核。改动类型 → 最小验证/文档更新动作的映射表由 [`AGENTS.md`](../AGENTS.md) 维护，本文不重复。架构/状态机见 [architecture.md](./architecture.md)，玩法契约见 [gameplay.md](./gameplay.md)。

## 本地运行

- 必须经 HTTP 服务打开（ES Module + Three.js CDN）：`npx --yes serve .` 或 `python -m http.server 8080`；不要双击 `index.html`。
- 无打包步骤、无 npm 运行时依赖；改 JS/CSS/HTML 后刷新即可。Node 20+（CI 用 26），Node 仅测试与 hooks 需要。

## 首次克隆（Git hooks）

| 项 | 行为 |
|----|------|
| 安装 | 先 `npm ci` 安装 ESLint 等 devDependencies；再 `npm run hooks:install` → 设置 `core.hooksPath=.githooks`（本地 git 配置，每个工作副本跑一次） |
| 普通 commit | 依赖已安装时先跑 `npm run lint` 全项目检查（未装 ESLint 时打印提示并仅运行零依赖的注释检查与文档结构检查），失败则拒绝提交；通过后校验 `js/version.js` 必须已入索引且无未暂存差异，再将 `VERSION` +1 并入同一次提交；否则拒绝且不改文件 |
| 跳过 | `git commit --no-verify` |
| 不 +1 | `amend` / `rebase` / `merge` / `cherry-pick` / `revert` 过程中 |
| amend 识别 | pre-commit 读父进程命令行（`/proc` 或 `ps`）识别；两者都不可用时按普通提交 +1 |

## Debug

| 入口 | 说明 |
|------|------|
| `owDebug()` / `owDebug(false)` | 开/关调试面板（首次开启才加载 Tweakpane CDN，不写 localStorage） |
| `owDebug.help()` | 控制台用法 |
| `owDebug.set({ invincible, lockLives, lockBombs, timeScale, skipDialogue })` | 改调试选项 |
| `owDebug.softJump(129)` | 软跳章节 id（保留分数资源；EX 起 id 129） |
| `owDebug.showcase()` | 弹种调试台：9 种弹陈列 + 真实判定可视化（调试章节 9001） |
| `owDebug.hitstop(0.5)` | 强制停帧（≤1s，回归自测） |
| `owDebug.kill()` | 清敌 + 清弹 + 本章成功 |
| 热键 | `F8` 面板、`F9` 循环加速 |
| URL 参数 | `?bulletdebug=1` 直接进弹种调试台；`?bulletartdir=<dir>` 覆盖弹幕贴图目录（本地预览素材）；`?bgrender=0` 跳过 3D 舞台出画（仅测试/诊断） |

实现：`js/debug.js`、`js/debugBullets.js`；完整 API 另含 `jump/next/clear/life/bomb/edit/route/state`，以 `owDebug.help()` 为准。

改变模拟的 Debug 选项或命令（加速、无敌、资源锁、跳章、清场等）使当局不可保存为普通录像；关闭选项不能恢复已失效录制。只显示面板/统计不影响录像。回放使用中性调试策略并拒绝修改模拟的外部命令。精确录像 E2E 必须从真实菜单开局，不能用 Debug 加速、锁资源或跳章建立确定性证据。

## 自动测试

| 命令 | 作用 |
|------|------|
| `npm run lint` | ESLint 10（flat config：`eslint.config.js`）检查 JS/MJS，再执行注释检查（`tools/check-comment-words.mjs`）与文档结构检查（`tools/check-docs.mjs`）；任何一项失败即非零退出 |
| `npm test` | `test/run-tests.mjs`：先执行 Node 语法/相对导入扫描，再优先 Bun 用例；无 Bun 时使用 Node 用例 |
| `npm run test:unit` | Node 单测/冒烟（`test/run-node.mjs` 加载共用用例与仅 Node 用例，经 `test/assert.js` 桥接 `node:test`） |
| `npm run test:syntax` | `node --check` 覆盖 `js/` `test/` `functions/` `tools/`，并校验相对 import 目标文件存在 |
| `npm run test:bun` | 强制 `bun test test/run-bun.test.mjs`，仅执行用例；完整提交前校验使用 `npm test` |
| `npm run test:e2e` | Playwright e2e（`playwright.config.mjs` + `test/e2e/*.spec.js`；devDependencies 为 `@playwright/test` 与 ESLint 工具链，不进浏览器产物） |
| `node tools/bg3d-capture/capture.mjs` | [背景节拍采样](../tools/bg3d-capture/README.md)，需 HTTP 服务与 Chromium；输出 21 mode × 3 个进度点的 PNG 和亮度、饱和度、绘制调用、三角形指标，并检查灰场均匀性 |
| 浏览器 | serve 后打开 `/test/`：`test/index.html` → `run.js` + `cases.js`（仅可跨环境的用例；浏览器另测主模块加载）；`test-results/e2e.json`（生成后）由 `test/e2e-results.js` 展示 |

- `test/cases.js` 注册浏览器/CLI 共用逻辑；`test/cases-node.js` 注册 CLI 宿主专属用例（含文件系统、IndexedDB/DOM 替身、存储写入与章节路线/练习回放）。新增用例按宿主边界选择注册，不能在浏览器替换原生 `window/document/localStorage`。
- `test/cases-bg3d.js` 检查印刷参数完整性和配置隔离；`test/cases-bg-lifecycle.js` 检查换景首帧的镜头、时钟、水面偏移，以及同一场景续章不重启。道中巡航跨越开场节拍后继续检查前进方向与帧间连续性，阶段切换检查中 Boss 减速和击破后恢复。实际章节与镜头阶段的接线由 `test/cases-chapter-routes.js` 检查。替身不验证 GPU 输出，构图与预算须通过 [WebGL 实拍](./level-backgrounds.md#9-验证方法)复核。
- 代码注释检查：`tools/check-comment-words.mjs`（零依赖词法扫描）检查 `js/` `test/` `tools/` `functions/` `css/` 与根级代码文件中的 `.js/.mjs/.css/.html/.py/.sh` 注释，拦截精确会话/历史痕迹词（`用户要求`/`用户调整`/`用户反馈`/`用户回报`/`试玩反馈`/`按反馈`/`实测`/`旧版`/`改前`/`PR-编号`）以及代码/脚本中的装饰性分区横幅；保留正当工程术语（如用户手势、打击反馈）。字符串、模板文本、正则、docstring 与玩家可见文案不在范围内；命中且含有效 why 时须改写措辞保留 why，禁止为过检删除 why。
- 文档结构检查：`tools/check-docs.mjs`（零依赖）检查根级 `*.md`、`docs/`、`tools/`、`assets/` 与 `.scratch/README.md`、`.scratch/th20-ref/README.md` 的相对链接存在性（`docs/archive/` 仅核对 `.md` 链接）；非归档文档禁止 `#L` 源码行号锚点；除 `local-environment.md` 与 `archive/` 外禁止仓库外机器路径与设备专属表述（见 [docs/README.md](./README.md) 信息红线）。
- CLI 不 import Three；`cases-load.js` 仅浏览器动态 import 主模块，`cases-functions.js` / `cases-syntax.js` 仅 CLI。
- 关卡行为与导航纯函数用例加入共享入口；资源/画布替身、真实结算/回放、生成工具的临时文件夹具加入 CLI 入口。素材管线的快速夹具：`python -B tools/test_tooling.py -v`，不运行完整素材生成或访问玩家存档。
- E2E：`playwright.config.mjs` 单 worker、隔离 Chromium `--mute-audio`、webServer `npx --yes serve . -l 3000`（复用已有 3000 端口）、JSON reporter 写 `test-results/e2e.json`；spec：`test/e2e/` 下 boot / smoke / menu / game / hud / touch / mobile-landscape / replay / settings / ranking-nomiss / chapter-routes / loading-petals（公共助手 `helpers.js`、`gameApi.js`）。
- `chapter-routes.spec.js` 从真实菜单开局，逐章裁定成功、推进转场与对话，覆盖阈值两端、巡查手选、两名 A5 对手和 EX 结局；另测退出补交失败的重试与放弃。它验证章节编排，不验证整局射击平衡。`replay.spec.js` 则用真实输入对照录制与回放的模拟结果。
- E2E 就绪助手：启动期任一必需资源失败（图片/Three/舞台构建）都会停在加载层并可「重新加载」，helper 直接抛出真实状态；运行期画面失败会显示 `#fatal-screen` 并停住游戏。无 GPU 的 CI 用 `?bgrender=0` 跑实时推进类用例。跑 e2e 需要可用的桌面浏览器环境（首次需 `npx playwright install chromium`）；本地不具备时以 `npm test` 为验证下限，完整 E2E 以 CI 为准。
- 用例判据：只保留已修 bug 的回归、任何正确实现都成立的不变量、真实集成。数值断言只用约束（分辨率、上下限、顺序、非负、单调），不冻结倍率、生命数、调参等设计值；全章生成序列由 `test/cases-chapter-invariants.js` 以 600 帧内数值有限、坐标/实体数有界、两次运行一致校验，不保存基线。测试替身只用于隔离宿主，不为替身自身行为写断言。

## CI

| 项 | 契约 |
|----|------|
| 工作流 | `.github/workflows/test.yml`：两个 job — `Test`（`npm ci` + `npm run lint` + `npm test`，每次 push/PR 都跑）+ `E2E`（`npm ci` + Playwright Chromium，上传 `test-results` Artifact） |
| E2E 范围 | 普通 PR 跑必过子集 `test/e2e/boot.spec.js` + `test/e2e/game.spec.js`；PR 加 `run-e2e` 标签或 `workflow_dispatch` 跑全量 |
| 合并门禁 | 见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)（required checks：`Test` + `E2E` + `CodeRabbit`）；逻辑加测进 `Test` job，浏览器加测进 E2E |
| 合入 | 一律功能分支 + PR（见 [`CONTRIBUTING.md`](../CONTRIBUTING.md)），required checks 全绿才合并 |

## 新增测试约定

1. 逻辑测试新建 `test/cases-<name>.js`，按环境加入 `test/cases.js`（共用）或 `test/cases-node.js`（仅 CLI）；参考 `test/assert.js`、`cases-stages.js` 与 `cases-storage-spawn.js`。
2. 纯函数/契约优先；不启主循环；页面级行为放 `test/e2e/*.spec.js`。
3. CLI 用例不得 import Three；浏览器检查主模块加载，CLI 的 `npm test` 在两种运行器下都先检查所有相对 import。
4. 新增相对 import 由 `npm run test:syntax` 自动校验；新增 e2e 交互须能在 `playwright.config.mjs` 的 webServer 下重跑。

## 手测清单（改动涉及玩法/UI 时）

- 开局 → 第一章 → 暂停/继续/回标题；Story 换章与路线触发。
- Bomb / Miss / 决死 Bomb；击破掉落、擦弹 Edit、中弹与结算与改前一致。
- 换面：过渡等待/冻结、章标题与结算条、对话衔接；改弹幕则打相关章（A4/A5 Letter、EX 道中 → 中 Boss → van 符卡）。
- 视觉资源失败：删除/拦截任一背景、弹幕或 UI 图片请求 → 启动失败页只提供「重新加载」；对局中触发 WebGL context lost 超时 → 错误面板停住游戏。
- 练习结束 → 重试/回菜单；Story Game Over → 续关/重试/入榜；Nomiss 被弹重开当前章、进度续接。
- 各菜单键盘焦点与 Esc/返回只触发一次音效；设置/键位、排行榜、录像保存/回放/导入导出。
- 触屏横屏：全屏拖动、低速、Item/Bomb/暂停；失焦/切后台后不粘键；关闭移动端限速后标记「作弊」。
- 与原作手感对照：射击、Bomb、擦弹 Edit、Item 消弹得分与改前一致（体感 + 同操作得分大致相同）。
- 结果写进 PR 手测要点；自动测试绿不等于可合并结束。

## 文档漂移复核（Agent Review）

改完代码、用户确认任务完成后，派 Review Subagent 对照本次 diff 检查：

1. 目录树与模块职责：新路径是否补、死路径是否删（[architecture.md](./architecture.md) 模块表）；根 `README.md` 只在项目简介/运行/授权变化时更新。
2. 状态机 / `Game.mode` / 难度 / 菜单是否与 `index.html` + `js` 一致（[architecture.md](./architecture.md)、`js/startMode.js`、`js/ui.js`）。
3. 数值与流程是否仍写死了常量：删掉复写现值，改为引用 `js/config.js` 键名（[gameplay.md](./gameplay.md)、[architecture.md](./architecture.md)）。
4. `AGENTS.md` 的「变更路径 → 最小验证 / 文档动作」映射表是否仍准确（路径、验证命令、对应文档指针）。
5. 贡献红线/流程若有变，同步 [`CONTRIBUTING.md`](../CONTRIBUTING.md)；测试入口/CI 变化检查本文件。
6. 有漂移则就地改文档，不另开「以后再写」的 TODO；不相关的长篇历史说明直接删，保持文档可扫读。
7. 文档只写当前状态：不写修改过程、历史对比、Agent 痕迹；文档维护规则见 [docs/README.md](./README.md)。
8. 增量 diff 新增注释是否只保留 why（不含复述代码、装饰性分区横幅、模块清单或纯场景物件旁白；分支合并或拆文件后须复核新文件）。
