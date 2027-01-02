# 贡献指南 — OWProject

欢迎参与 **OTTOWiki Project**（东方风弹幕 H5）。本文是贡献流程与合并门禁的权威；架构、玩法、视觉、测试细节按 [`AGENTS.md`](./AGENTS.md) 的条件路由查对应文档。

## 0. 分支策略（强制）

**禁止向 `main` 直接推送代码。** 所有改动：最新 `main` 拉功能分支 → commit → push → PR → `main`。

```bash
git fetch origin
git checkout main
git pull origin main
git checkout -b feat/short-topic    # 或 fix/…、docs/…
# … 修改、npm test、commit …
git push -u origin HEAD
# 在 GitHub 开 PR → base: main
```

| 允许 | 禁止 |
|------|------|
| 推 `feat/*`、`fix/*`、`docs/*` 等非 `main` 分支 | `git push origin main` |
| 经 PR merge 进 `main`（**可自合**） | 在 GitHub 网页直接改 `main` 上的文件 |

仓库已启用分支保护 `protect-main`：无法直推，须经 PR 且状态检查通过。

## 1. 环境

- Node.js 20+（CI 用 26）；浏览器 + 本地 HTTP 服务。
- **无** npm 运行时依赖、**无**打包器；勿引入 webpack/vite/React 等，除非维护者明确要求。
- 首次 clone 先 `npm ci`（Playwright/ESLint 等 devDependencies），再跑 `npm run hooks:install`（每个工作副本一次）。
- 运行、Debug、测试命令见 [`docs/testing.md`](./docs/testing.md)。

## 2. 工作方式（红线）

1. **一次一件事**：一个 PR / 一次提交聚焦一个目标。
2. **不破坏运行效果**：玩家可见手感、得分、章节流程、UI 流程应与改前一致；有意改行为须在 PR 说明里写清，并附手测要点。
3. **按改动面定向验证**：提交前按 [`AGENTS.md`](./AGENTS.md) 的「变更路径 → 最小验证」执行；失败在本改动内修到通过。
4. **任务来源**：GitHub issue。未指派或未经确认的 issue 不擅自开工产品代码；范围以 issue/PR 描述为准。
5. **自动测试绿 ≠ 可合并**：涉及玩法/UI 时按 [`docs/testing.md`](./docs/testing.md) 手测关键路径，并在 PR 写明手测要点。
6. **保持纯前端静态可托管**：ES modules、浏览器原生加载。

## 3. 提交与版本

- 提交信息说明**为什么**（中英文均可）；聚焦本改动，勿混无关文件。
- 启用 hooks 后普通 `git commit` 自动把 `js/version.js` 的 `VERSION` +1 并入**同一次**提交；amend / rebase / merge / cherry-pick / revert 过程中不 +1。
- pre-commit 在已安装依赖时先跑 `npm run lint`，失败则拒绝提交；修复后重试，或按下列方式 `--no-verify` 跳过。
- 普通提交前 `js/version.js` 必须已入索引且无未暂存改动；否则 hook 在升版前拒绝。先暂存或移开该文件的改动，不让自动升版夹带未选内容。
- 营销版本只改 `VERSION_NAME`；**不必**手改 `VERSION`；跳过 hook 用 `git commit --no-verify`（仅在有理由时）。
- **不要**提交含真实部署 hash 的 `js/git-hash.js`（仓库内保持 `DEPLOY_GIT_HASH = ''`）。
- 版本字段语义与发版构建见 [`docs/architecture.md`](./docs/architecture.md)。

## 4. PR 门禁与自检

合并门禁（ruleset `protect-main`）：required checks = **`Test`** + **`E2E`** + **`CodeRabbit`**，允许作者自合。
每个 PR 真实跑 E2E 必过子集（boot + game 冒烟）；全量 E2E 由最终集成 PR 打 `run-e2e` 标签或 `workflow_dispatch` 触发一次。

作者自检：

- [ ] 目标分支 **`main`**，且基于较新的 `main`
- [ ] 本地定向验证通过；PR 上 **`Test`**、**`E2E`**、**`CodeRabbit`** 绿
- [ ] 最终集成 PR 已跑全量 E2E
- [ ] 未改 playfield 逻辑尺寸；出怪/出弹走 spawn API
- [ ] `npm run lint` 通过
- [ ] 已对照本 PR 增量 diff 复核新增注释（仅留 why，合并/拆文件后复核新文件；命中注释检查时改写保留 why 而非删除）
- [ ] 已对照本 PR 增量 diff 复核新增文档（无配置值复写、易变计数、`#L` 行号锚点或未标注仓库外路径）
- [ ] 有意行为变化已写在 PR 说明；手测要点已附
- [ ] 按 AGENTS 映射表同步了对应文档（文档规则见 [`docs/README.md`](./docs/README.md)）

## 5. Review 要求

- diff 符合「一次一件事」，无无关大扫除。
- 不违反架构/玩法硬约束（见对应领域文档）。
- 无静默改手感/得分/流程。
- 增量 diff 中新增注释仅保留 why（合并或拆文件后不回退为冗余注释/横幅），新增文档不复写易变配置值或引用未标注的仓库外路径。
- 测试覆盖改动面；仅 CI 绿不够时要求补手测说明。
- 劣质/糊弄式生成代码：直接 Request changes，要求缩小范围或重写。
- 文档漂移复核清单见 [`docs/testing.md`](./docs/testing.md)。

## 6. 不要做

- **向 `main` 直接 push 或绕过 PR 合入**
- 为 Stage Select / 剧情进度加锁关（除非明确改需求）
- 引入打包器、框架、运行时 npm 依赖「顺手现代化」
- 静默用错误角色立绘/Boss 脸顶替缺图
- 在 `collision.js` 里做得分、掉落、播 SFX（应返回事件由 combat 消费）
- 把多个任务揉进一次大爆炸改动
- 未被明确要求时向 `AGENTS.md` 或领域文档追加流程/历史内容
