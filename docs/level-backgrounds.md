# 关卡版面背景系统

> 状态：现行实现（3D 唯一背景；随代码更新）

版面背景 = 每关独立的超写实 3D 舞台（`js/bg3d/`），是玩家可见背景的唯一实现。没有 Canvas 2D 绘卷回退、没有左侧 Three 印象场景、没有自动降级：Three/WebGL/后处理/贴图任一层失败都显示错误并允许重新加载。屏幕外围另有独立的外围舞台底材（`js/stageBackdrop.js`）。素材授权总表见 [`assets/NOTICE.md`](../assets/NOTICE.md)；仓库外路径/证据（未入库，clone 后不存在）见 [`local-environment.md`](./local-environment.md)（⚠️）。

## 1. 视觉方向

- **超写实 × 超现实**：真实材质与光照下的不可能场景——真实照片 PBR 材质（ambientCG CC0）、程序化 IBL、实时阴影、体积光、雾墙、镜面水；倒悬鸟居、浮空巨月/巨轮、悬浮绘卷画幅拼贴、数据门、无限回廊。
- **绘卷 × 数据印刷舞台**：东方绘卷（公有领域日本绘画处理后的大气底、和纸/金箔/朱印/印刷颗粒）与数据/维基母题（草稿纸、十六进制、404、署名卷轴、键政覆写）同框；不是复刻原作背景。
- **每关独立镜头导演 + 永续穿越哲学**：21 mode 各有自己的运镜节奏；镜头只负责「在路上」，开场后沿各自路线持续巡航，中 Boss 放缓，突破后再起速；背景是不可达的永续世界，不是「即将进入的门」。
- **可读性硬约束**（任何场景都必须满足）：版面中心 60%×60% 保持低对比雾/暗部（HSV V 均值 ≤14%），不出现高反差纹理、人脸、文字；同屏高饱和像素占比 <6%，亮色弹幕（白/青/粉/黄）在任意场景可辨；上下边缘压暗/让位，保证倾向条、自机区、Letter/分数可读；危险/高亮信息只在边缘或与事件同步（如 Boss 出现时地标点亮）。

## 2. 文件架构

| 路径 | 职责 |
|------|------|
| `js/bg3d/stage3d.js` | 450×600 WebGL 舞台：渲染器/相机/后处理/场景过渡/雾与粒子/永续穿越；失败 throw 或 `onError` 上报，不直出、不回退 |
| `js/bg3d/cameraDirectors.js` | 21 mode 镜头导演（`makeCameraDirector` + `sample` 契约）；确定性，不消费玩法随机流 |
| `js/bg3d/materials.js` / `geometry.js` | 共享照片 PBR、程序化 IBL 与纹理缓存；几何、Billboard 和场景道具直接消费材质；照片材质未预载即 throw，水面法线保留程序化生成 |
| `js/bg3d/assets.js` | 共享素材：绘卷 plate（`loadScenePlate`/`plateImage`）与 mat 图（`preloadMaterials`/`getMaterialImage`/`getTintedMaterial`）；加载失败 reject，Node 可 import |
| `js/bg3d/palettes.js` | 11 stage 调色板与印刷分级（`STAGE_PALETTES`、`PRINT_DEFAULTS`，纯数据，Node 可 import） |
| `js/bg3d/threeLoader.js` | Three.js 多 CDN 懒加载（镜像顺序、可重试；`setThree` 供测试注入） |
| `js/bg3d/textTexture.js` | Canvas 文字纹理（`makeTextTexture`） |
| `js/bg3d/scenes/index.js`、`js/bg3d/scenes/<stage>.js` | 21 mode → builder 聚合；每 stage 的 mid/boss 构图与氛围 |
| `js/playfieldBg.js` | 对外入口：`createPlayfieldBackground(canvas3d)`（`PlayfieldBackground` 包装：`warmup/setMode/update/draw/dispose`、`onError`、`retry`）；`preloadPlayfieldBg()` 必须成功 |
| `js/stageBackdrop.js` | 外围 `.stage-bg` 双层底材：`preloadStageBackdrops()` 必须成功；`applyStageBackdrop(mode,{boss})` 直接 reveal |
| `js/bgModes.js` | stageKey→mode 唯一登记；`PLAYFIELD_BG_TEX`/`STAGE_BACKDROP` 路径；`bgModeFor`/`stageForMode`/`resolveBgMode`/`backdropFor`（未知值 throw） |
| `index.html`、`css/battle-layout.css`、`css/style.css`、`js/chapterFlow.js`、`js/game.js`、`js/main.js` | 层叠/样式、切场接线、预载与启动失败/运行期致命错误 UI |

## 3. 3D 主路径

### 3.1 渲染链（`js/bg3d/stage3d.js`）

```
PBR 场景（真实照片 albedo/normal/roughness，必须预载成功；程序化 IBL + 实时阴影，PCFShadowMap）
  → HDR（半浮点）RenderTarget
  → 亮部提取（阈值 0.82）
  → 两级可分离高斯泛光（1/4 分辨率）
  → 合成：色散、ACES 色调映射、阴影/高光双色分级、径向暗角、全幅印刷曲线与纸色颗粒
  → #playfield-bg3d
```

- 相机基准 fov 56、眼高 1.4、视线基准高 1.3；场景 450×600、pixelRatio 1、渲染上限 40fps（主循环 60Hz）；景物沿 +Z 循环逼近。
- 阴影：方向光正交框 ±26、far 90，阴影图固定 1024；小碎块传 `{castShadow:false}` 省开销。
- 后处理无条件初始化：`_initPost()` 失败 = 舞台构建失败（throw），不存在直出渲染分支。
- 同一场景全幅使用相同的曝光和高光压缩曲线，仅保留自然径向暗角。中心 60% 是测量范围，不是遮罩；通过场景雾、光照、材质与构图留出弹幕空间，不按屏幕位置压暗交战区。颗粒只调明度，暗部混入低饱和纸色。
- `paletteForMode` 按默认、stage、Boss 顺序合并 `print` 参数。`skyIntensity` 只控制可见天空的亮度，与材质的 IBL 强度独立；`exposure`、`contrast`、`vignette`、`grain`、`aberration` 在切场时写入合成 pass。

### 3.2 层级 z 顺序（硬约束）

- `#playfield-bg3d`（z0）在 2D 版面 canvas `#playfield`（z1）之下；两者同尺寸 450×600，CSS 铺满。
- `#playfield` 的 CSS 必须有 `background: transparent`，否则会完全遮住 3D 舞台；`test/cases-bg3d.js` 守卫此约束。
- `#playfield` 只画弹幕/自机/HUD 等玩法层，不是背景兜底；背景只来自 3D 舞台。

### 3.3 材质、几何与 Billboard（`js/bg3d/materials.js` / `geometry.js`）

- **Billboard**：`ctx.plateTexture()` / `ctx.plateCrop(sx,sy,sw,sh)` 把公有领域绘卷裁成悬浮画幅（`artPanel`）；`ctx.textSprite()` 生成文字 Billboard；`geometry.sprite()` 始终面向相机。绘卷只作为真实表面/画幅出现，不是平面贴图背景。
- **真 3D 部件**：`torii`、`pagoda`、`obelisk`、`spokedWheel`、`ferrisWheel`、`lantern`、`eye`、`bottle`、`gate`、`ground`。
- **超现实部件**：`moon`、`skyEye`、`volumetricBeam`、`mistSheet`、`waterFloor`、`floatingRocks`、`coinField`、`shardField`、`curtain`、`lightString`、`hangingLights`、`artPanel`、`giantSeal`、`hexLattice`。
- **材质与 IBL**：`materialTextureSet(kind)` 覆盖 12 类照片材质（`wood`/`lacquer`/`stone`/`granite`/`metal`/`rust`/`gold`/`asphalt`/`paper`/`ceramic`/`glass`/`fabric`）：`assets/bg/tex/<kind>-{albedo,normal,rough}.avif`（512×512；albedo 为 sRGB 灰度，normal 为 NormalGL 非颜色图，rough 为灰度非颜色图；按 kind 的 repeat 平铺、anisotropy 4、生成 mipmap）。normalScale 按表面收敛（`lacquer` 0.9、`ceramic` 0.8、`glass` 0.3，其余 1）；`pbr(color,{kind,normalScale})` 的显式 `normalScale` 优先。**12 类照片 kind 未预载即 throw**；直连材质同步补图：`glass()` 用 glass 法线，`panel()`/`artPanel()` 用 paper 的 normal+roughness，`lantern()` 用 paper 的 map+normal+roughness，`eye()`/`skyEye()` 用 glass 法线，`curtain()` 用 fabric 的 normal+roughness，`moon()` 环形山用 granite PBR。`environment(renderer, mode, palette)` 程序生成 equirect 天空（双月、云带、地平雾）→ PMREM，同时作可见天空与反射环境，按 mode 缓存上限 3 张。
- **水面例外**：`waterFloor` 使用程序化法线，不属于 12 类照片贴图；共享法线的 offset 由当前场景时间与流速计算，不累加上一关的偏移。normalScale/roughness/metalness/envMapIntensity 在内部做安全 clamp。
- **缺素材 = 构建失败**：`ctx.plateTexture`/`ctx.plateCrop`/`ctx.matTexture`/`materialTextureSet` 未预载或缺失即 throw，场景 builder 不做 `if (!tex) continue` 静默跳过。
- **资源归属**：切场和释放时遍历场景树，释放实例网格自己的实例缓冲及场景私有几何、材质、贴图；共享 PBR/IBL 缓存由 `materials.js` 统一管理，不随某一场景销毁。

### 3.4 镜头导演（`js/bg3d/cameraDirectors.js`）

- 每 mode 一套导演：`sample({u,t,boss,stage,palette}) → {x,y,z,lookX,lookY,lookZ,fov,roll,gain}`；`stage3d` 只负责应用结果与场景过渡。
- 手段按关自由组合：变速、转向、升降、横移、环绕、停顿、倾斜（dutch）、步进（stutter），不要求每关全用一遍，各关语言不同。
- **确定性与平滑**：镜头只依赖背景步长与实际进章顺序，不读取墙钟或玩法随机流。导演的 `u` 是开场进度，限制在 0..1，`t` 是连续镜头时间。横移、转向、视场角与侧倾用连续曲线，逐帧检查包含开场结束后的路段。
- **章节节奏**：`chapterFlow.startChapter` 通过 `setMode(mode, { transition, phase })` 传递阶段。普通道中为 `mid`，中 Boss 为 `midboss`，击破后的道中为 `pursuit`，紧接 Boss 的最后一段道中为 `approach`，正式 Boss 与巡查为 `boss`。同 mode 续章保留场景与镜头时间，平滑改变行进速度和视线高度。中 Boss 放缓镜头、粒子与流动景物，场景内机关继续按场景时钟运行。切场和恢复 WebGL 时从当前阶段重新构建。
- **持续巡航**：道中和巡查用各自的速度、周期计算路程，开场 `sample` 与后续 `cruise(over)` 在同一条路程曲线上衔接。Boss 使用 `postArrivalCruise(over)` 继续推进，登场后逐渐放缓横摇与环绕。
- **空间参照**：近景留在世界坐标，远景保留独立动作。S1 由俯瞰断梁下探到水面，S2 俯看流冰再抬头巡检，S3 桥面分组回收，冷暖桥道分岔再合流。A 线依次斜穿摊位、掠过镜海浮卷、沿轮缘升降，B 线依次连续穿拱、从高处切入雨巷、从供塔间缓升。EX 纸架仅部分跟随转向，近处书页与远处校样分层移动。
- **无限世界**：可回收景物越过镜头 12 单位后回收到前方 138 单位（雾遮接缝）；水/地/雾/体积光/天体/粒子等 `ambient` 层随镜头平移，世界不耗尽。

### 3.5 场景 builder 契约（`js/bg3d/scenes/<stage>.js`）

```js
export function mid(ctx) {
  const { palette, K } = ctx;                 // palette：数值色 skyTop/skyBot/ink/accent/accent2/glow/fog/seal/ambient
  ctx.atmosphere({ bg: palette.skyBot, fogColor: palette.fog, fogDensity: 0.02,
                   ambient: palette.ambient, dirColor: palette.glow, dirIntensity: 0.7 });
  ctx.add(K.ground({ y: -10, color: palette.ink }));
  ctx.field((i) => K.torii({ color: 0x6a2630 }), { count: 5, zNear: -22, zFar: -90, xRange: 26, xAbsMin: 12 });
  ctx.animate(obj, { spinZ: 0.2, bob: { amp: .3, speed: .5 }, pulse: { amp: .06, speed: 2 } });
  ctx.points({ count: 80, color: 0xf0ead4, size: .16, type: 'paper', xRange: 26, yRange: 22, zNear: -4, zFar: -70, speed: 2 });
  ctx.textSprite('404', { x: -6, y: 5, z: -20, w: 5, h: 2.4, fill: '#ffd166' });
  ctx.setSpeed(12); ctx.setSway(0.6, 0.35);
}
```

- 每个 stage 模块导出 `{ mid, boss }`（`patrol` 只有 `mid`）；场景只使用 `ctx.K` / `ctx.*`；禁止 DOM 事件、网络、`Math.random`、`Date.now`，随机用 `K.hash01(seed)` / `K.rr(seed,min,max)`。
- `ctx.K.makeCanvas(w,h)` 可绘制场景专用票面、校样等离屏印版，`CanvasTexture` 由持有节点的 `userData.disposeTextures` 登记释放。`ctx.plateCrop` 与 `ctx.textSprite` 的纹理由舞台登记，跨实例共用的材质和几何只释放一次。
- 每次新建或重建 mode 将动画时间与导演时间归零，正常出画路径在 `setMode` 内执行零时刻更新，首帧可直接 `draw`；同 mode 续章不重启。每步先求当前镜头再运行 `ctx.updater(dt,t)`，便于边缘地标跟随本帧视锥。
- 可回收景物用 `ctx.field` / `ctx.add`；水/地/雾/光/天体/粒子等 ambient 部件由 `ctx.add` 自动标记、随镜头跟随；逐帧自定义动画用 `ctx.animate` / `ctx.updater`。
- 构图：大物体用 `xAbsMin` 让出中心；`zNear ≤ -20` 避免糊脸；中心 60% 保持低对比、亮弹幕可辨。
- **mid→boss 升级**：同一 stage 共享视觉母题，Boss 在地标状态、构图与动作上形成第二幕，并叠加 `STAGE_PALETTES.*.boss` 调色板。
- builder 完成后统一遍历 root 收集水面、雾、光束、布料等特效，因此 Group 内和先加入后追加的子节点同样参与更新；同一节点仅登记一次，切场后旧节点停止更新。

### 3.6 转场

- **3D**：切 mode 前捕获后处理画面（半分辨率快照），present pass 做 1.05s 交叉淡化 + 反向推镜 + 闪白；日常帧零额外 pass。快照失败会中断切场并上报（包装层报错）。
- **外围底材**：`#stage-bg` / `#stage-bg-next` 双层 0.6s 交叉淡入；同一底材路径只更新 boss 滤镜（`data-boss`），不重播淡入。
- `prefers-reduced-motion`：直接切换/闪白，不做淡化（无障碍行为，不是失败降级）。

## 4. 外围舞台底材（`js/stageBackdrop.js`）

- `getStageBackdropPaths()` 返回 11 张去重路径；`preloadStageBackdrops()` 全部加载成功才放行启动，任一失败 = 启动失败（reject），无「保留旧层/纯色」兜底。
- `applyStageBackdrop(mode,{boss})` 假定预载已完成，直接 reveal；`backdropFor(mode)` 对未知 mode throw。
- `index.html`：`.game-backdrop` 内 `#stage-bg` + `#stage-bg-next` 两层（`aria-hidden`）；`battle-print.avif` 是 `.game-backdrop` 的常驻 CSS 底材（非失败兜底）。
- CSS：`.stage-bg` 绝对铺满、`opacity:0`、`transition: opacity .6s cubic-bezier(0.22,1,0.36,1)`；`.has-bg{opacity:1}`；`.stage-bg-next{z-index:0}`；`[data-boss="1"]` 略提饱和/对比。

## 5. 失败处理与重试

启动期（`js/main.js` `preloadAll`）必须全部成功：Three 模块、全部图片、绘卷 plate、mat 素材、真实 PBR 贴图、外围底材；任一失败显示启动失败与「重新加载」，不允许带病进入。

运行期：

- 舞台构造/场景构建/后处理/贴图缺失/`setMode` 异常 → `PlayfieldBackground` 置 failed、调用一次 `game.playBg.onError(err)`；`main.js` 显示全屏致命错误（`#fatal-screen`，只允许重新加载），游戏停止，不静默降级。
- `update`/`draw` 抛错 → 同上（失败后包装层所有方法 no-op，不抛给主循环）。
- **WebGL context lost**：给 1500ms 恢复窗口；恢复后原地重建场景（失败→onError）；超时→onError。不卸载画布、不主动丢弃 WebGL 上下文、不切换到任何 2D 实现。
- `PlayfieldBackground.retry()` 可在不刷新页面的自动化/接线中重建当前 mode 的舞台（失败会再次 `onError`）；玩家可见错误面板只提供整页「重新加载」。

## 6. 调试开关

| 参数 | 含义 |
|------|------|
| `?bgrender=0` | **仅测试/诊断**：舞台照常构建，但 `update`/`draw` 直接 return（不渲染）。用于 headless/E2E 确定性；不是自动兜底，正常玩家路径始终渲染 |

## 7. 分面 brief

> 21 mode = 10 stage × mid/boss + `patrol` 单 mode；`ex_mid`/`ex_boss` 与 A 线共用章节结构、素材独立。细节以 `js/bg3d/scenes/<stage>.js` 为准。

| stage | mid 视觉母题 | boss 升级 |
|-------|--------------|-----------|
| `s1` 维基外围·零散草稿 | 断梁间墨版遮蚀纸月，两岸金边散页，水里仍有完整的鸟居线稿 | 朱月在金齿印轮中沿斜缝错开，分栏绘卷翻起，水下月弧无法套准 |
| `s2` 编辑日常·审核冲突 | 金睑巨眼轮流审视冰封卷宗，墨条与「驳」印交替落下 | 朱色日轮缩瞳，两翼锁链勒紧冰棺，「封」印点亮 |
| `s3` 分歧的十字路口 | 水上岔桥分赴冷色绘卷折扇与朱金印轮，收扇与落印呼应 | 断桥交替抬升，双扇反折，印轮反向咬合，纸屑与碎箔分流 |
| `patrol` 中立拦截·404 | 淹水邮路、相背的 404 门牌与卡信的邮筒；冷暖巡灯轮流扫过雨幡 | 两章复用同一场景 |
| `a4` 门百梁·方尖碑推销 | 金碑集市两侧喇叭喊价，齿孔券从入会、升级到返利逐张涨价 | 倒悬碑林与金屏下，VIP 印轮交替压制成串代理券 |
| `a5` 署名权争夺 | 镜海双卷，左卷只留剥落的印框，右卷「名」印浮起，纸屑横渡 | 巨印盖落迸出金箔，对岸镜面震裂，空框下坠 |
| `a6` 一美个·哈机密乐园崩坏 | 旋糖摩天轮卡齿，糖壳断口露锈，吊厢灯窗逐格熄灭 | 轮缘错轴坠斜，赤月前倒挂的木马与破损画篷反转 |
| `b4` 赌人时尚·独轮创车 | 墨漆肋拱收束血水隧道，左侧浮起纸牌，右侧朱黑赌轮逼近 | 双轮反向咬合，锈齿吞牌，金箔火屑飞散 |
| `b5` 棍电噢哆·推退辩论 | 雨巷朱印「推」与青墨「退」挂幌隔街交替亮起，灯影落进涟漪 | 巷顶「世界第一等」五印漆匾依次翻亮，绘卷巨灯摇曳 |
| `b6` 拉斯特神炫·虾油风油精终局 | 墨青雾中供幡与金轮相对，玻璃瓶中荧液从莲座缺瓣滴落 | 供瓶倒倾，毒液落水，对岸绘卷王座的绿眼在金刺之间开合 |
| `ex` EX 键政覆写 | 两版校样并列，朱线抽离旧画，青色光标逐行补写 | 双列齿孔纸连续进纸，金笔划去原画，「覆」「写」朱印交替压落 |

## 8. 素材与处理规范

- **授权**：仅公有领域/CC0（Met `isPublicDomain:true`、CMA `share_license_status:"CC0"`、Wikimedia `PD-old`/`PD` 元数据为证据；3D 材质贴图取自 ambientCG 的 CC0 1.0 素材，授权依据 <https://ambientcg.com/license>）；不使用 AI 生成图、聚合站/Stock/「免费商用」、东方原作素材与同人图。
- **来源记录**：每个源记录作品名、作者、年代、馆藏号、来源页 URL、图片 URL、许可证与证据文件；[`assets/NOTICE.md`](../assets/NOTICE.md) 为可读总表，`tools/bg-assets/sources.json` 与 `tools/bg3d-textures/sources.json` 为机器可读权威。源图与许可证证据不随仓库分发。
- **输出清单**：

| 路径 | 规格 | 用途 |
|------|------|------|
| `assets/bg/scene/<stage>.avif` | 900×1200 竖幅，中心压暗/低频，无高对比内容、人脸、文字 | 版面绘卷 plate（`PLAYFIELD_BG_TEX`；3D 中作 Billboard 裁片） |
| `assets/bg/backdrop/<stage>.avif` | 1600×1000，左右压暗、印刷质感 | 外围舞台底材（`STAGE_BACKDROP`） |
| `assets/bg/mat/{gold,washi,ink}.avif` | 512×512 不透明，金箔底纹/和纸纤维/墨晕 | 3D 表面/地面画幅材质 |
| `assets/bg/mat/{wave,mist,cloud,grass,plum}.avif` | 1024×512 RGBA 灰度透明（白=不透明） | 3D 雾/云/草木/浪剪影 Billboard |
| `assets/bg/tex/<kind>-{albedo,normal,rough}.avif` | 512×512 ×36（12 kind × 3 通道）；albedo sRGB 灰度、normal 为 NormalGL 非颜色、rough 为灰度非颜色；单文件 ≤80KB | 版面 3D 舞台真实照片 PBR 材质（`materialTextureSet`，未预载即构建失败） |

- `<stage>` = `s1,s2,s3,patrol,a4,a5,a6,b4,b5,b6,ex`；mid/boss 共用 plate 与 backdrop，boss 观感差异由运行时调色与场景升级产生，不另存素材。
- `<kind>` = `wood,lacquer,stone,granite,metal,rust,gold,asphalt,paper,ceramic,glass,fabric`（12 类，各 3 通道）。
- **预算**：版面 plate 中心 60% 亮度均值 ≤14%（V），外围底材整体均值 ≤18% 且左右各 22% 宽度额外压暗；单 plate ≤120KB、单 backdrop ≤220KB；3D 材质贴图单文件 ≤80KB（81920B）、36 文件合计 ≤2.5MiB，且必须全部可解码为 512×512 AVIF；必须检查 AVIF 实际解码效果。
- **处理基调**：绘画 → 裁切取景 → 色阶/双色调映射到该面主色 → 压暗 + 暗角 + 和纸纤维/颗粒 → 中心低频化；保留笔触与金箔/墨韵，不描摹原作角色，避免可辨识宗教造像（雷神面部避开或裁掉）；外围可保留屏风折痕/装裱边作印刷质感。
- **处理脚本**：`tools/bg-assets/fetch-sources.sh` 默认按锁定 URL 与 SHA-256 取图，`FORCE=1` 仅重取锁定来源，`--refresh` 才同步刷新来源、字节、证据与清单；`build-assets.sh` 用 `layer_cache.py` 依据配方、源字节和产物识别缓存。3D 材质贴图仍由 `tools/bg3d-textures/fetch-sources.sh`（下载 ambientCG 1K-JPG 源包 + CC0 证据）与 `build-textures.sh`（生成 36 张 AVIF + 预算校验 + 复核联系表）处理，清单 `tools/bg3d-textures/sources.json`。

## 9. 验证方法

- **固定节拍**：[采样工具](../tools/bg3d-capture/README.md)按 `u=0/0.5/1` 输出 21 mode 的 63 张无 HUD 实拍与指标。中心 V ≤14%，全屏 HSV S ≥0.7 的像素占比 <6%；每 mode 三帧的绘制调用、三角形峰值分别对照同环境基线，增幅不超过 20%。三帧采样不代表全程峰值或实际帧率。另用均匀灰场检查合成链，关闭暗角与颗粒后全屏 V 极差不得超过 1/255。

- **自动测试**：`npm test` 内的 `test/cases-bg-schema.js`（mode/stage/plate/backdrop/mat 登记与严格解析、Node import 安全与预载 reject、调色板）与 `test/cases-bg3d.js`（21 builder/镜头导演互异与 `u>1` 稳定/场景源码无 `Math.random`/`Date.now`/无裸 THREE 与 Lambert/无直出与 URL 降级参数/无 plate 材质缺失跳过/包装层失败上报与 context lost 恢复窗口/retry/36 张 PBR 贴图预算/Node 预载 reject/层叠 CSS/过渡结构）；`test/cases-three.js`（Three 懒代理与镜像顺序）。
- **生命周期回归**：`test/cases-bg-lifecycle.js` 核对切场/释放的实例缓冲与共享资源边界、完整场景树内嵌套特效只更新一次及旧节点停止更新；资源释放断言不等价于显卡内存测量，不替代真实 WebGL 实拍。强预载路径下不测试迟到素材补烘或 2D/左侧降级。
- **节奏复核**：在同一面分别查看开场、开场节拍后、中 Boss、击破后的道中与 Boss 登场的连续画面。另抽查前几面、分线、终盘与 EX，确认近景穿越、远景揭示、弹幕可读性和同场续章的连续性。
- **截图对比**：每面 mid/boss 拍 450×600 版面与全屏（含外围底材），与改动前 baseline 并排（无历史 baseline 时先自建留档），逐项记录已匹配/差距/下一改动；检查 HUD 与题字遮挡、亮弹幕可辨性、移动端横屏裁切。材质项：固定 2.0s 预热与 `transition:false` 逐 mode 拍 450×600 并算 RMSE，按 100% 局部裁切目检真实材质细节与 UV 拉伸/接缝错位/闪烁/纯色丢失，另在真实游戏入口 844×390 横屏抽查 HUD 与可读性。
- **失败路径抽查**：拦截 plate/backdrop/mat/PBR 贴图请求（404）或断网 → 启动失败并显示原因+重新加载；运行中拦截 `webglcontextlost`（`WEBGL_lose_context`）验证 1500ms 恢复窗口与超时报错；`?bgrender=0` 验证不渲染但流程可跑。必须通过真实运行路径验证，不能只靠单测。
- 证据目录与参考图路径（未入库，clone 后不存在）见 [`local-environment.md`](./local-environment.md)（⚠️）。
