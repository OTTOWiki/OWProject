# 关卡美术改进计划

> 状态：进行中的方案（非现行规格）；2026-12-13。现行实现、失败语义与素材契约见 [level-backgrounds.md](./level-backgrounds.md)；UI 实拍验收流程见 [ui-visual.md](./ui-visual.md)。本文只给方向与验收，不写具体构图、数量或参数；具体设计在实现 PR 内结合实拍决定。
> 参考实现：TH20 STD 背景系统的只读快照见 [`.scratch/th20-ref/`](../.scratch/th20-ref/README.md)。它是另一个游戏的实现，只对照机制，不搬数值。

## 0. 范围

关卡美术 = 玩家在关卡内看到的场景美术，共四层：

| 层 | 实现 | 现状 |
|---|---|---|
| 版面 3D 舞台 | `js/bg3d/`（450×600 WebGL） | 21 mode builder、照片 PBR、实时阴影、HDR 后处理 |
| 版面绘卷 plate | `assets/bg/scene/<stage>.avif` | 11 张 900×1200，mid/boss 共用 |
| 外围舞台底材 | `assets/bg/backdrop/<stage>.avif` + `#stage-bg` | 11 张 1600×1000，0.6s 双层交叉淡入 |
| 常驻印刷层 | `assets/bg/battle-print.avif` | `.game-backdrop` 的 CSS 底材 |

不含：角色立绘、敌机与弹幕贴图的实现（`js/draw/`）、HUD 与菜单排版（见 [ui-visual.md](./ui-visual.md)）、BGM/SFX；但场景与弹幕共同的总体风格归入 §5.1。

## 1. 判定

- 管线不是瓶颈：PBR、程序化 IBL、实时阴影、HDR、Bloom、ACES 已具备，450×600 / 40fps 的固定预算也没有新增降级空间。
- 成品度是瓶颈：场景主体仍是程序化几何（全部 builder 合计 `box` 54、`cylinder` 21、`torus`/`ring` 28）、平铺照片材质与连续数学曲线；手绘内容少、密度低、画面整体压暗。
- 目标：把「每关可辨识的美术语言」变成可勾选的验收项，而不是继续追加渲染技术。

## 2. 现状盘点

### 2.1 资产

| 资产 | 数量/规格 | 入口 | 预算 |
|---|---|---|---|
| 版面绘卷 | 11 张 900×1200 AVIF | `tools/bg-assets/`、`assets/bg/scene/` | 单张 ≤120KB，中心 60% V 均值 ≤14% |
| 外围底材 | 11 张 1600×1000 AVIF | `tools/bg-assets/`、`assets/bg/backdrop/` | 单张 ≤220KB，整体均值 ≤18%，左右各 22% 压暗 |
| 3D 场景材质 | 8 张（gold/ink/washi/wave/mist/cloud/grass/plum） | `assets/bg/mat/` | 不透明/透明两类，按用途裁切 |
| PBR 贴图 | 12 类 × 3 通道 = 36 张 512² AVIF | `tools/bg3d-textures/`、`assets/bg/tex/` | 单张 ≤80KB，合计 ≤2.5MiB |

素材来源：公有领域 / CC0 博物馆藏品与 ambientCG CC0，处理与授权逐项记录在 [assets/NOTICE.md](../assets/NOTICE.md)；关卡场景素材不使用 AI 生成图。

### 2.2 关卡结构

- 11 stage → 21 mode（`js/bgModes.js` 单一登记）；mid/boss 共用同一张 plate 与 backdrop。
- boss 观感差异来自 `js/bg3d/palettes.js` 的调色升级、`scenes/<stage>.js` 的构图加码、以及 CSS `.stage-bg[data-boss="1"]` 的 `saturate(1.12) contrast(1.04)`。
- 3D 场景由 `js/bg3d/scenes/<stage>.js` 的 builder 直接搭：`ctx.add` / `ctx.field` / `ctx.points` / `ctx.atmosphere` / `ctx.animate` / `ctx.updater`。
- 每 mode 一套镜头导演：`js/bg3d/cameraDirectors.js` 的 `sample({u,t,boss,stage,palette})`，只依赖章节时间。

### 2.3 现有守卫

- `test/cases-bg3d.js`：21 mode builder 全覆盖、palette 数值与 boss 可区分、PBR 贴图齐全且不超预算、`#playfield` 必须透明、转场与双层底材存在、21 套导演互不重复。
- `test/cases-bg-lifecycle.js`、`test/cases-bg-schema.js`、`test/cases-assets.js`：生命周期、登记表与素材存在性。
- `npm test` 的 syntax 覆盖 `tools/`；截图验收流程见 [ui-visual.md](./ui-visual.md)。

### 2.4 当前缺口

- 没有入库的每关截图基线：现有捕获脚本与输出在本地 `.scratch/`，clone 后不存在，无法做前后对比与验收。
- 每关美术方向只有 [level-backgrounds.md](./level-backgrounds.md) §7 的文字 brief，没有可勾选的验收项。
- 后处理参数（曝光、Bloom、暗角、颗粒、色散）硬编码在 `js/bg3d/stage3d.js` 的 uniform 初值，没有按关调节入口。
- 场景几何与绘制量没有预算，新增场景没有可回归的上限。

## 3. 差距诊断

1. **内容来源**：TH20 的画面是成品手绘 ANM 图层（单关可达 12 张 512² 贴图、56 段动画、100 个关键帧标签）；本作是代码现场生成的几何与照片材质。
2. **介质**：TH20 的 3D 只负责运镜与视差，画面质量由 2D 插画决定；本作上真 3D，几何简化与材质平铺直接暴露。
3. **密度**：TH20 单关最大 148 个 QUAD、49 个 INSTANCE；本作单场只有 16–39 处手写构图调用，其余靠重复与抖动。
4. **预算**：中心 60% 低对比 + 暗角 0.46 + 颗粒 0.011 叠加后画面发闷，结构难辨。
5. **编排**：TH20 的手工时间轴有停顿与揭示；本作的连续曲线平滑但缺少节拍。

## 4. 分期计划

### P0 基线与工具（前置，低风险）

**任务**
- 新增 `tools/bg3d-capture/`：一条命令产出 21 mode × 3 个时间点（`u=0 / 0.5 / 1`）的 450×600 无 HUD 截图，并输出指标 JSON（中心 60% V 均值、高饱和像素占比、边缘带亮度、亮度直方图）。
- 输出目录不进库（沿用 `.gitignore` 的证据/临时目录约定），脚本与 README 入库。
- 在报告中记录每关当前 draw call / 三角形数量，作为 P2 的场景预算基线。

**交付**：可重跑的捕获脚本 + 首份 21 mode 基线报告（PR 附件）。

**验收**：21×3 全部产出；指标可复算；脚本不依赖原提交者机器的路径。

### P1 绘卷与外围底材（中风险）

**任务**
- 按 P0 基线逐关重取景：中心保留低频结构与主视觉轮廓，避免压暗到结构消失。
- 更新 `tools/bg-assets` 配方与 `sources.json` 指纹；来源变化同步 [assets/NOTICE.md](../assets/NOTICE.md)。
- 维持现有预算：单 plate ≤120KB、单 backdrop ≤220KB、中心 V≤14%、整体 ≤18%、两侧 22% 压暗。

**交付**：新 plate/backdrop + 处理配方 + NOTICE 记录。

**验收**：P0 指标对比 + 人工并排对比；来源仍为公有领域/CC0，无 AI 生成图。

### P2 3D 场景构图（高风险，逐关提交）

**任务**
- 按 §5 方向逐关推进；每关实现 PR 先写不超过 3 句方向说明，再动场景。
- 主视觉用 `artPanel` / plate 裁片承担大面积背景与近景遮挡，恢复图层纵深（对照 TH20 的 0–7 背景 / 8–11 前景分层）。
- 剪影按方向选择实现：需要曲线的部件用 `lathe` / `tube`，其余保留 `box`；不预设数量与位置。
- 引入场景预算：单场 draw call / 三角形不超过 P0 报告记录的当前峰值 +20%。

**交付**：`js/bg3d/scenes/*.js` 与 `js/bg3d/geometry.js` 的逐关调整。

**验收**：§5 验收问题在对应 `_mid` / `_boss` 实拍中通过；中心可读性不降；40fps 渲染上限不变；`npm test` 通过。

### P3 调色与氛围（中风险）

**任务**
- 把曝光、对比、暗角、颗粒、色散从 `stage3d.js` 抽成每关可配（palette 字段或 scene 数据），保留全局默认值。
- 可读性从全局低对比改为「雾 + 局部压暗 + 边缘让位」，中心保留结构可见度。
- boss 切换作为氛围事件推进（调色、雾、地标点亮），不重载场景。

**交付**：`js/bg3d/palettes.js` 扩展 + `stage3d.js` 接线 + 文档同步。

**验收**：21 mode 截图；中心 V≤14% 预算保留；mid/boss 至少两个维度可区分（调色/母题/光照）。

### P4 镜头与转场（中低风险）

**任务**
- 导演在连续曲线之外支持关键帧/节拍事件（停顿、转向、揭示），保持 `sample()` 契约与确定性。
- 转场维持 1.05s 交叉淡化 + 推镜 + 闪白；`prefers-reduced-motion` 直切。

**交付**：`js/bg3d/cameraDirectors.js` 与 `stage3d.js`。

**验收**：60/120fps 无跳变；每 mode 在节拍点截图；`test/cases-bg3d.js` 守卫同步更新。

### P5 验收与回归（每阶段执行）

- `npm test`；涉及视觉的改动按 [ui-visual.md](./ui-visual.md) 实拍并排对比；E2E 跑冒烟。
- 文档同步：契约变化更新 [level-backgrounds.md](./level-backgrounds.md)，素材变化更新 [assets/NOTICE.md](../assets/NOTICE.md)，工具/用例变化更新 [testing.md](./testing.md)。
- 失败语义不变：缺图、后处理或 WebGL 失败仍走错误 + 重新加载，不降级。

## 5. 总体风格与每关方向（只定方向，不定构图）

### 5.1 总体风格

**现状（事实）**

- 11 套 stage 调色板多数是「一个基底色相 + 一个强调色」：7/11 关的色相平均离散 ≤34°（a4 35°、b6 79°、patrol 4° 等），其余关靠一个互补强调色（s1 77°、b5 84°）。
- 11 关的基底色相散在整个色环（s1 11°、s2 208°、s3 336°、a4 35°、a5 265°、b5 313°、b6 79°、ex 287°），关与关之间没有共享底色。
- 画面同时存在三套视觉语言：UI/绘卷 plate 是纸、墨、金、朱印印刷；3D 场景是照片 PBR + 单色雾；弹幕是 9 种 tint 精灵（`js/draw/bulletArt.js`），颜色由章节里 44 个散落 hex 指定（426 次使用）。
- 后处理的暗角、颗粒、分级对所有关卡是同一套参数：有统一滤镜，没有统一风格。

**方向（只给方向，不写具体配色、形状、参数）**

- 把已在 UI / plate 成立的「绘卷 × 数据印刷」提为全局语法：场景、弹幕、HUD 共享同一套基底母题（纸、墨、金箔、朱印、印刷颗粒、数据覆写），各关只变强调与地标，不变整族色。
- 每关的色彩改成三层关系（基底 / 强调 / 事件），而不是一套同族色铺满全部元素。
- 弹幕的颜色与形状从关卡语言派生，不在章节代码里散写 hex；派生方式由实现 PR 定。
- 风格评审只问两件事：11 关首屏并排，像不像同一部作品；单关内除基底外，是否存在第二个色相关系。

### 5.2 单关方向

方向 = 这关要让玩家感觉到什么、不要变成什么。具体地标、数量、参数、镜头由实现 PR 先给方向说明再定，本文不预设。

| stage | 现状（事实） | 方向 | 边界（不要） |
|---|---|---|---|
| `s1` | 鸟居回廊 + 巨月 + 镜面水 + 悬浮绘卷 + 雾 | 未完成的草稿：回廊被月亮截断，水面里是另一份底稿 | 干净的日式庭院明信片 |
| `s2` | 冰封审核殿 + 电路墙 + 雪 + 冷雾 | 被审核的冻土：巨眼是审判者，不是装饰 | 科幻机房 |
| `s3` | 虚空双色神殿 + 左右 A/B 门 + 冷暖光束 | 必须选一边：两套视觉语言在路口对撞 | 对称的普通大门 |
| `patrol` | 雨夜监视塔 + 404 + 探照灯 + 红雨 | 404 不是符号，是雨夜里找不到的地址 | 赛博城市夜景 |
| `a4` | 金箔集市 + 方尖碑 + VIP 门 + 金币雨 | 推销到令人不适：越亮越像传销现场 | 富贵庙会 |
| `a5` | 镜像神社浮岛 + 名/署 + 水面 | 署名被抢走：镜像里一边是名，一边是空 | 对称神社明信片 |
| `a6` | 糖粉乐园 + 倒置摩天轮 + 裂纹 | 坏掉的乐园：甜味和铁锈同时出现 | 粉色童话 |
| `b4` | 血红隧道 + 巨轮 + 荆棘 + 火星 | 赌局收网：巨轮在隧道尽头压过来 | 鬼屋 |
| `b5` | 霓虹雨巷 + 灯笼串 + 招牌 + 积水 | 雨夜里的吆喝：招牌比巷子更响 | 霓虹赛博 |
| `b6` | 毒雾王座 + 宝瓶 + 宝塔 + 绿光 | 毒雾里的宝瓶：神圣和腐蚀是一件事 | 绿色毒沼 |
| `ex` | 数据门 + 页面风暴 + 碑林 + 二进制雨 | 页面被覆写：门后面不是世界，是编辑器 | 普通传送门 |

每关复盘只问三个问题（答案由实拍讨论，不预设）：

1. 第一眼能不能说出这关「在讲什么」，而不是「有什么」？
2. 有没有一个能被记住的地标或画面？
3. 关与关之间，不看 UI 能否分辨？

## 6. 验收与度量

- **截图**：21 mode × `u=0/0.5/1`，450×600，无 HUD；改动前后并排对比。
- **可读性（硬）**：中心 60% V 均值 ≤14%；同屏高饱和像素 <6%；上下边缘压暗；中心不出现文字与高反差纹理。
- **总体风格（新）**：11 关首屏并排能认出是同一部作品；单关内除基底外存在第二层色相/材质关系。具体阈值由风格评审定。
- **可辨识（新）**：按 §5 三个问题逐关复盘；第一眼说不出「在讲什么」= 不通过。相邻关调色可区分；boss 与 mid 至少两个维度不同（调色/母题/光照）。
- **预算**：plate、backdrop、PBR 贴图大小沿用现行上限；单场 draw call / 三角形不超过 P0 基线峰值 +20%。
- **性能**：450×600、pixelRatio 1、渲染上限 40fps、阴影图 1024 不变；不新增后处理 pass。

## 7. 变更路由

| 改动路径 | 必办 |
|---|---|
| `js/bg3d/**`、`js/bgModes.js`、`js/stageBackdrop.js` | `npm test` + [level-backgrounds.md](./level-backgrounds.md) + 实拍截图 |
| `assets/bg/**` | 加载冒烟 + [assets/NOTICE.md](../assets/NOTICE.md) + 预算校验 |
| `tools/bg3d-capture/**`、`tools/bg-assets/**`、`tools/bg3d-textures/**` | `npm test` + 对应 README |
| `js/bg3d/cameraDirectors.js`、`js/bg3d/stage3d.js` | `npm test` + `test/cases-bg3d.js` 守卫同步 |
| `docs/**` | 相对链接与引用路径存在；同步 [README.md](./README.md) 索引 |

## 8. 不做什么

- 不引入引擎、框架或运行时依赖。
- 不改角色立绘、敌机与弹幕贴图、HUD/菜单排版。
- 不新增关卡或 mode；不扩素材许可范围（只用公有领域/CC0）。
- 不改变 450×600、40fps、pixelRatio 1 的舞台预算。
- 不搬 TH20 的 D3D9、二进制布局与坐标数值（原作内部分辨率 640×480）。
- 不为「3D」而 3D：2D 图层优先。

## 9. 参考索引

| 文件 | 用途 |
|---|---|
| `.scratch/th20-ref/README.md` | 快照来源、许可与读法 |
| `.scratch/th20-ref/stage_background/background.hpp` | STD 对象/实例/指令结构 |
| `.scratch/th20-ref/stage_background/vm.cpp` | 时间轴脚本与插值执行 |
| `.scratch/th20-ref/stage_background/camera_motion.cpp` | 运镜预设 |
| `.scratch/th20-ref/stage_background/draw.cpp` | 分层、雾与过渡 |
| `.scratch/th20-ref/std/st04a.std.txt` | 最大单关脚本样例 |
| `.scratch/th20-ref/anm/st04wla.anm.txt` | 单关手绘贴图与关键帧规模 |
| `tools/bg-assets/`、`tools/bg3d-textures/README.md` | 素材处理与来源核验 |
