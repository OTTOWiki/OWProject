# 关卡美术改进计划

> 状态：进行中的方案（非现行规格）；2026-12-13。现行实现、失败语义与素材契约见 [level-backgrounds.md](./level-backgrounds.md)；UI 实拍验收流程见 [ui-visual.md](./ui-visual.md)。本文只记录范围、方向、分期与验收入口。
> 参考实现：TH20 STD 背景系统的只读快照见 [`.scratch/th20-ref/`](../.scratch/th20-ref/README.md)。它是另一个游戏的实现，只对照机制，不搬数值。

## 0. 范围

关卡美术 = 玩家在关卡内看到的场景美术，共四层：

| 层 | 实现 | 现状 |
|---|---|---|
| 版面 3D 舞台 | `js/bg3d/`（450×600 WebGL） | 21 mode builder、照片 PBR、实时阴影、HDR 后处理 |
| 版面绘卷 plate | `assets/bg/scene/<stage>.avif` | 11 张 900×1200，mid/boss 共用 |
| 外围舞台底材 | `assets/bg/backdrop/<stage>.avif` + `#stage-bg` | 11 张 1600×1000，0.6s 双层交叉淡入 |
| 常驻印刷层 | `assets/bg/battle-print.avif` | `.game-backdrop` 的 CSS 底材 |

不含：角色立绘、敌机与弹幕贴图（`js/draw/`）、HUD 与菜单排版（见 [ui-visual.md](./ui-visual.md)）、BGM/SFX。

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
- 每场 1–2 个高细节主视觉，其余降为剪影、雾层或远景，避免基础几何占满画面。
- 用 `artPanel` / plate 裁片承担大面积背景与近景遮挡，恢复图层纵深（对照 TH20 的 0–7 背景 / 8–11 前景分层）。
- 提高剪影复杂度：`torii`、`pagoda` 等改用 `lathe` / `tube` 曲线，降低 `box` 占比。
- 引入场景预算：单场 draw call / 三角形不超过 P0 报告记录的当前峰值 +20%。

**交付**：`js/bg3d/scenes/*.js` 与 `js/bg3d/geometry.js` 的逐关调整。

**验收**：每场主视觉可指认；中心可读性不降；40fps 渲染上限不变；`npm test` 通过。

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

## 5. 每关方向

| stage | 现有母题 | 改进重点 | boss 升级重点 |
|---|---|---|---|
| `s1` 维基外围·零散草稿 | 镜面浅水、无限鸟居回廊、暖灯笼、巨月、悬浮绘卷 | 回廊纵深与水面反射分层，赤月落进构图 | 朱红鸟居点亮、赤月齿轮、天空倒影回廊、金色尘埃 |
| `s2` 编辑日常·审核冲突 | 冰封审核圣殿、六角电路墙与冻原、冷雾、数据流条 | 冷色层次统一，电路墙做前景遮挡与结构光 | 巨眼张开、墙缝雷光、悬浮之眼巡天 |
| `s3` 分歧的十字路口 | 虚空双色神殿、悬空石道、左右 A/B 巨门 | 左右冷暖分区明确，路口中轴一眼可读 | 巨门全开、双色气流对撞、倒影第三门 |
| `patrol` 中立拦截·404 | 雨夜荒原监视塔、旋转探照灯、404 全息、红雨 | 塔与光柱做主视觉，雨幕分层 | 单 mode，无独立 boss 视图 |
| `a4` 门百梁·方尖碑推销 | 金箔集市、方尖碑阵列、推销巨门、金币票据雨 | 方尖碑阵列节奏化，金箔材质去平铺 | 倒悬方尖碑转亮、VIP 金匾、票券风暴 |
| `a5` 署名权争夺 | 蓝粉镜像神社浮岛、署名巨卷、双向涡旋 | 左右岛与倒影的镜像关系明确 | 双岛互旋、巨大署名封印、镜面碎裂 |
| `a6` 一美个·哈机密乐园崩坏 | 糖粉崩坏乐园、倒置摩天轮、融化糖果 | 摩天轮剪影做地标，糖粉分层 | 摩天轮失控、糖衣剥落露黑铁、气球爆裂 |
| `b4` 赌人时尚·独轮创车 | 血红隧道、巨轮与荆棘、雨湿血水 | 隧道收束做纵深，巨轮做地标 | 巨轮爬升、荆棘暴长、倒转轮、血色光柱 |
| `b5` 棍电噢哆·推退辩论 | 霓虹雨巷、灯笼串与积水 | 巷深与灯串节奏，积水反射 | 招牌脱离墙体全亮、仰拍大招牌、霓虹故障闪 |
| `b6` 拉斯特神炫·虾油风油精终局 | 毒雾王座、玻璃宝瓶、宝塔防御塔 | 毒雾分层，宝瓶做主视觉 | 宝瓶碎裂悬浮、倒悬塔群、绿色巨眼 |
| `ex` EX 键政覆写 | 数据门、页面风暴、服务器碑林、二进制雨 | 门框做中轴，碑林与雨做后景 | 门崩解为两半、全屏覆写、无尽数据回廊 |

## 6. 验收与度量

- **截图**：21 mode × `u=0/0.5/1`，450×600，无 HUD；改动前后并排对比。
- **可读性（硬）**：中心 60% V 均值 ≤14%；同屏高饱和像素 <6%；上下边缘压暗；中心不出现文字与高反差纹理。
- **可辨识（新）**：主视觉 2 秒内可指认；相邻关调色可区分；boss 与 mid 至少两个维度不同（调色/母题/光照）。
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
