# AGENTS.md — OWProject

东方风弹幕 STG（纯前端 H5：ES Module + Canvas + Three.js CDN，无打包器、无框架、无运行时依赖）。
**权威顺序**：可运行代码 > `docs/` 现行契约 > 方案/报告；贡献流程以 [`CONTRIBUTING.md`](CONTRIBUTING.md) 为准。代码与文档冲突时以代码为准，并在本次改动内同步文档。

## 红线

1. **禁止直推 `main`**：一律功能分支 + Pull Request；本地 commit 不等于获准推送/合并。
2. **文档只写当前事实与可执行契约**：禁历史叙述、变更过程、「之前/改为/用户要求」、Agent 修改痕迹。非归档文档（含进行中方案）不复写 `config.js` 现值、易变代码计数与 `#L` 源码行号；定量现状快照放绑定 commit 的 `docs/archive/evidence/` 或由脚本产出。
3. **本文件只放通用基线与路由**：领域规则写进对应 `docs/` 文档；未被明确要求不得向本文件追加内容。
4. **仓库外/未入库信息不进仓库文档**：只存在于提交者机器、未随仓库提交的路径、环境变量、工具配置、证据/参考图目录，不得写进 `docs/` 外的现行文档；必须登记时只写在 `docs/local-environment.md` 或归档证据中，标 ⚠️「未入库；clone 后不存在」，不得当作依赖（定义见 [`docs/README.md`](docs/README.md) 信息红线）。
5. **玩家可见文案不写版本说明/修复列表/PR 摘要**：这类内容只进 Git、文档、发布说明。
6. 不引入打包器、框架、运行时 npm 依赖。
7. **代码注释只留 why、类型注解与机器指令**：禁复述代码、装饰性分区横幅、模块功能清单、历史/任务号、会话痕迹词与纯场景物件旁白；命中注释检查时须改写保留 why，禁止为过检直接删 why。

## 条件路由（按改动路径/操作读对应文档）

| 触发 | 必读文档 |
|------|----------|
| 任何代码改动 | [`docs/architecture.md`](docs/architecture.md)：坐标硬约束、目录、模块职责、状态机、章节流、存档、版本 |
| `js/config.js`、`js/stages/**`、`js/patterns.js`、`js/entities.js`、`js/collision.js`、`js/gameCombat.js`、`js/input.js`；玩法/难度/手感/弹幕改动 | [`docs/gameplay.md`](docs/gameplay.md) |
| `css/**`、`index.html`、`js/ui.js`、`js/gameDraw.js`、`js/draw/**`、`js/assets.js`、`js/audio.js`、各级 UI 屏幕；视觉/音频改动与截图验收 | [`docs/ui-visual.md`](docs/ui-visual.md) |
| `js/bg3d/**`、`js/bgModes.js`、`js/playfieldBg.js`、`js/stageBackdrop.js` | [`docs/level-backgrounds.md`](docs/level-backgrounds.md) |
| 运行、调试、测试、E2E、CI、新增用例 | [`docs/testing.md`](docs/testing.md) |
| 分支/PR/提交/发版/hooks | [`CONTRIBUTING.md`](CONTRIBUTING.md)（版本字段语义见 architecture） |
| 仓库外引用/原提交者环境（⚠️ 未入库） | [`docs/local-environment.md`](docs/local-environment.md)（⚠️ 非规格） |
| 文档边界与索引 | [`docs/README.md`](docs/README.md) |

## 变更路径 → 最小验证 / 文档动作

只跑与改动面相关的最小验证，不做无条件全量回归；全量 E2E 只在发布/集成 PR 跑。

| 变更路径 | 最小验证 | 必须同步的文档 |
|---|---|---|
| 仅 `**/*.md`、`docs/**` | 相对链接与引用路径存在；抽核与代码一致 | 文档本身；索引变动同步 `docs/README.md` |
| `js/**` 逻辑（`game.js`、`collision.js`、`gameCombat.js`、`chapterFlow.js`、`storage.js`、`replay*.js`、`ranking*.js`、`runStats.js`） | `npm test`；行为变化补/改 `test/cases-*.js` | `docs/architecture.md`（契约变化时；新增/删除/重命名模块或目录必须更新目录树与模块表） |
| `js/config.js` 平衡、`js/stages/**`、`patterns.js`、`entities.js` | `npm test` + 手测相关章；跨难度改动抽查多个难度 | `docs/gameplay.md` |
| `js/input.js`、`js/settingsForm.js`、键位/触屏 | `npm test` + 桌面与横屏触屏手测 | `docs/gameplay.md`（操作） |
| `css/**`、`index.html`、`js/ui.js`、`js/gameDraw.js`、`js/draw/**`、`js/assets.js`、`js/audio.js`、屏幕模块 | `npm test` + 按 `docs/ui-visual.md` 实拍截图对比；触屏改动加横屏实拍 | `docs/ui-visual.md` |
| `js/bg3d/**`、`js/bgModes.js`、`js/playfieldBg.js`、`js/stageBackdrop.js` | `npm test` + 实拍截图 + 断网/缺素材时「错误 + 重新加载」抽查 | `docs/level-backgrounds.md` |
| `assets/**` | 对应界面实拍加载冒烟；AVIF 格式与来源核对 | `assets/NOTICE.md`；表现变化同步 `docs/ui-visual.md` |
| 玩家可见文案（`MANUAL_CHAPTERS`、`dialogue.js`、结算/横幅/提示） | 手测对应界面显示；不写版本说明/修复列表 | `docs/ui-visual.md`（玩家可见文案红线） |
| `test/**`、`playwright.config.mjs`、`package.json`（scripts/devDependencies）、`.github/workflows/**` | `npm test`；E2E 改动跑对应 spec | `docs/testing.md` |
| `functions/api/**`、`tools/**` | `npm test`（syntax 覆盖 `functions/`、`tools/`）；脚本按其 README 或所属文档自检 | 对应 `tools/*/README.md` 或领域文档 |
| `js/version.js`、`.githooks/**`、`tools/inject-deploy-hash.mjs` | 不手改 `VERSION`；本地验证 hash 后 `git checkout -- js/git-hash.js` | `docs/architecture.md`（版本）；流程变化同步 `CONTRIBUTING.md` |

可跳过：纯文档、纯注释、仅素材元数据的改动不需要跑 `npm test`。任何 `js/` 逻辑、`test/`、CI 改动至少跑 `npm test`。

## 最短命令

```bash
npx --yes serve .    # 本地运行（必须 HTTP 服务；改后刷新）
npm test             # 语法 + 单元/冒烟（提交前）
npm run test:e2e     # Playwright（改 E2E 或关键流程时）
```

细节（hooks、Debug、测试矩阵、CI 门禁、手测清单、文档漂移复核）见 [`docs/testing.md`](docs/testing.md)。

## Agent 交付基线

- 一次一件事：一个 PR 一个目标，原子提交；不把无关重构混进同一 PR。
- 需求口径有歧义（`#N` 编号、`×N` 量词、时长口径等）时，先问清再动手；不要靠翻仓库/历史猜需求。
- 行为变化（难度/弹幕/流程/UI 可见变化）在 PR 说明里写清，并附手测要点。
- 提交/推送前按上表完成验证；合并 required checks 见 [`CONTRIBUTING.md`](CONTRIBUTING.md)（作者可自合）。
- 提交前对照本次 `git diff` 复核新增注释（仅留 why；分支合并或拆文件后须复核新文件）与新增文档（无配置值复写、易变计数、`#L` 行号或未标注仓库外路径）。
- 玩家可见玩法说明以游戏内 Manual 为准（`js/config.js` 的 `MANUAL_CHAPTERS`）；玩家可见文案规则见 `docs/ui-visual.md`。
