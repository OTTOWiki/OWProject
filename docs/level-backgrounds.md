# 关卡版面背景系统

> 状态：现行实现（3D 主路径 + 2D 绘卷兜底；随代码更新）

版面背景 = 每关独立的超写实 3D 舞台（`js/bg3d/`）；Three/WebGL 失败时自动回退 Canvas 2D 绘卷（`js/bg/`）。外围舞台底材与素材规范独立于两者。素材授权总表见 [`assets/NOTICE.md`](../assets/NOTICE.md)；仓库外路径/证据（未入库，clone 后不存在）见 [`local-environment.md`](./local-environment.md)（⚠️）。

## 1. 视觉方向

- **超写实 × 超现实**：真实材质与光照下的不可能场景——真实照片 PBR 材质（ambientCG CC0，程序化兜底）、程序化 IBL、实时阴影、体积光、雾墙、镜面水；倒悬鸟居、浮空巨月/巨轮、悬浮绘卷画幅拼贴、数据门、无限回廊。
- **绘卷 × 数据印刷舞台**：东方绘卷（公有领域日本绘画处理后的大气底、和纸/金箔/朱印/印刷颗粒）与数据/维基母题（草稿纸、十六进制、404、署名卷轴、键政覆写）同框；不是复刻原作背景。
- **每关独立镜头导演 + 永续穿越哲学**：21 mode 各有自己的运镜节奏；镜头只负责「在路上」，节拍后继续低速巡航，不抵达、不驻留；背景是不可达的永续世界，不是「即将进入的门」。
- **可读性硬约束**（任何场景与降级方案都必须满足）：版面中心 60%×60% 保持低对比雾/暗部（HSV V 均值 ≤14%），不出现高反差纹理、人脸、文字；同屏高饱和像素占比 <6%，亮色弹幕（白/青/粉/黄）在任意场景可辨；上下边缘压暗/让位，保证倾向条、自机区、Letter/分数可读；危险/高亮信息只在边缘或与事件同步（如 Boss 出现时地标点亮）。

## 2. 文件架构

| 路径 | 职责 |
|------|------|
| `js/bg3d/stage3d.js` | 450×600 WebGL 舞台：渲染器/相机/后处理/场景过渡/雾与粒子/永续穿越（景物回收、ambient 跟随）；构造或运行期失败由工厂回退 2D |
| `js/bg3d/cameraDirectors.js` | 21 mode 镜头导演（`makeCameraDirector` + `sample` 契约）；确定性，不消费玩法随机流 |
| `js/bg3d/kit.js` | 3D 部件库：真实照片 PBR 材质（程序化兜底）、程序化 IBL、绘卷 Billboard、真 3D 与超现实部件 |
| `js/bg3d/scenes/index.js`、`js/bg3d/scenes/<stage>.js`、`_atmo.js` | 21 mode → builder 聚合；每 stage 的 mid/boss 构图与通用氛围 |
| `js/playfieldBg.js` | 对外入口：`createPlayfieldBackground` → `AdaptivePlayfieldBackground`（3D 优先/失败回退），保留 `PlayfieldBackground`、plate/2D 材质/真实 PBR 贴图预载与路径查询 |
| `js/bgModes.js` | stageKey→mode 唯一登记；`PLAYFIELD_BG_TEX`/`STAGE_BACKDROP` 路径；`bgModeFor`/`backdropFor`/`resolveBgMode` |
| `js/bg/renderer.js` | 2D 兜底渲染（静态层烘缓存 + 动画层 + 粒子 + fx） |
| `js/bg/{schema,materials,particles,atoms}.js`、`js/bg/scenes/*` | 2D 场景 schema/校验、素材染色缓存、粒子系统、共享原子与兜底场景数据（与 3D 同 brief，为 3D 提供 stage 锚点） |
| `js/bg/backdrops.js` | 外围 `.stage-bg` 双层底材切换 |
| `backgrounds/*` | 左侧共享 Three 印象场景（版面 3D 启用时不渲染）；装饰随机源可注入（`StageBackground(canvas,{rand})`），不消费玩法种子流 |
| `index.html`、`css/style.css`、`js/chapterFlow.js`、`js/game.js`、`js/main.js` | 层叠/样式、切场接线、预载与 `?no3dleft` |

## 3. 3D 主路径

### 3.1 渲染链（`js/bg3d/stage3d.js`）

```
PBR 场景（真实照片 albedo/normal/roughness，未就绪/缺失时回退程序化；程序化 IBL + 实时阴影，PCFShadowMap）
  → HDR（半浮点）RenderTarget
  → 亮部提取（阈值 0.82）
  → 两级可分离高斯泛光（1/4 分辨率）
  → 合成：ACES 色调映射 + 阴影/高光双色分级 + 色散 + 暗角 + 胶片颗粒 + sRGB
  → #playfield-bg3d
```

- 相机基准 fov 56、眼高 1.4、视线基准高 1.3；场景 450×600、pixelRatio 1、渲染上限 40fps（主循环 60Hz）；景物沿 +Z 循环逼近。
- 阴影：方向光正交框 ±26、far 90，阴影图尺寸受 `?bgshadow` 控制；小碎块传 `{castShadow:false}` 省开销。
- 后处理初始化异常或 `?bgpost=0` → 直出渲染，不影响场景内容。

### 3.2 层级 z 顺序（硬约束）

- `#playfield-bg3d`（z0）在 2D 版面 canvas `#playfield`（z1）之下；两者同尺寸 450×600，CSS 铺满。
- `#playfield` 的 CSS 必须有 `background: transparent`，否则会完全遮住 3D 舞台；`test/cases-bg3d.js` 守卫此约束。
- 左侧 `#bg3d` Three 印象场景（`backgrounds/*`）在版面 3D 启用时不渲染。

### 3.3 部件与 Billboard 契约（`js/bg3d/kit.js`）

- **Billboard**：`ctx.plateTexture()` / `ctx.plateCrop(sx,sy,sw,sh)` 把公有领域绘卷裁成悬浮画幅（`artPanel`）；`ctx.textSprite()` 生成文字 Billboard；`kit.sprite()` 始终面向相机。绘卷只作为真实表面/画幅出现，不是平面贴图背景。
- **真 3D 部件**：`torii`、`pagoda`、`obelisk`、`spokedWheel`、`ferrisWheel`、`lantern`、`eye`、`bottle`、`gate`、`ground`。
- **超现实部件**：`moon`、`skyEye`、`volumetricBeam`、`mistSheet`、`waterFloor`、`floatingRocks`、`coinField`、`shardField`、`curtain`、`lightString`、`hangingLights`、`artPanel`、`giantSeal`、`hexLattice`。
- **材质与 IBL**：`materialTextureSet(kind)` 覆盖 12 类材质（`wood`/`lacquer`/`stone`/`granite`/`metal`/`rust`/`gold`/`asphalt`/`paper`/`ceramic`/`glass`/`fabric`），优先返回真实照片 PBR 贴图集（`photo:true`）：`assets/bg/tex/<kind>-{albedo,normal,rough}.avif`（512×512；albedo 为 sRGB 灰度，normal 为 NormalGL 非颜色图，rough 为灰度非颜色图；按 kind 的 repeat 平铺、anisotropy 4、生成 mipmap）。normalScale 按表面收敛（`lacquer` 0.9、`ceramic` 0.8、`glass` 0.3，其余 1）；`pbr(color,{kind,normalScale})` 的显式 `normalScale` 优先。贴图未就绪或加载失败时回退程序化 albedo/normal/roughness（值噪声、木纹、金属拉丝、锈斑、湿沥青、纸纤维、水面涟漪等）。直连材质同步补图：`glass()` 用 glass 法线，`panel()`/`artPanel()` 用 paper 的 normal+roughness，`lantern()` 用 paper 的 map+normal+roughness，`eye()`/`skyEye()` 用 glass 法线，`curtain()` 用 fabric 的 normal+roughness，`moon()` 环形山用 granite PBR。`environment(renderer, mode, palette)` 程序生成 equirect 天空（双月、云带、地平雾）→ PMREM，同时作可见天空与反射环境，按 mode 缓存上限 3 张。
- **贴图预载与热重建**：`preloadPlayfieldBg()` 并行预载 scene plate、2D 材质与全部真实 PBR 贴图（失败项解析为 `null`、Promise 永不 reject、不阻塞启动）；贴图未就绪时 `materialTexturesPending()` 为真，`stage3d.setMode` 置 `_plateMissing`，`PlayfieldStage3D.refresh()` 在素材到达后重建当前场景一次；2D 路径按自身素材就绪重烘。
- `waterFloor` 的水面法线保留程序化版本（逐帧滚动 offset 的动画水面，不属于 12 类照片贴图）。
- `waterFloor` 内部对 normalScale/roughness/metalness/envMapIntensity 做安全 clamp，防止移动的无意义镜面闪光。

### 3.4 镜头导演（`js/bg3d/cameraDirectors.js`）

- 每 mode 一套导演：`sample({u,t,boss,stage,palette}) → {x,y,z,lookX,lookY,lookZ,fov,roll,gain}`；`stage3d` 只负责应用结果与场景过渡。
- 手段按关自由组合：变速、转向、升降、横移、环绕、停顿、倾斜（dutch）、步进（stutter），不要求每关全用一遍，各关语言不同。
- **确定性与平滑**：只依赖章节内时间；禁止 `Math.random`/`Date.now`，不消费玩法随机流；模块边界把 `u` clamp 到 0..1（`u>1` 相机保持抵达位），节拍后的前进由 `stage3d` 负责。禁止 `Math.sign` 二值跳变、逐帧 fov/roll 硬切，用连续曲线（如 `tanh`）+ 幂次包络，避免 60/120fps 下视觉抽搐；回归守卫见 `test/cases-bg3d.js`。
- **永续巡航**：导演节拍 `dur` 结束后，`stage3d` 以 `postArrivalCruise(over)` 继续低速前进（约 0.9 单位/s 起、随时间缓增），镜头不抵达、不驻留。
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
- 可回收景物用 `ctx.field` / `ctx.add`；水/地/雾/光/天体/粒子等 ambient 部件由 `ctx.add` 自动标记、随镜头跟随；逐帧自定义动画用 `ctx.animate` / `ctx.updater`。
- 构图：大物体用 `xAbsMin` 让出中心；`zNear ≤ -20` 避免糊脸；中心 60% 保持低对比、亮弹幕可辨。
- **mid→boss 升级**：同一 stage 共享视觉母题，boss builder 在构图上加对称/发光/体积光/脉冲/更密粒子/地标状态变化，并叠加 boss 调色板（`paletteForMode` 读取 `js/bg/scenes/_stub.js` 的 `STAGE_PALETTES.*.boss`），不是换一张图；3D 是主实现，2D 场景按同 brief 兜底、不追平细节。

### 3.6 转场

- **3D**：切 mode 前捕获后处理画面（半分辨率快照），present pass 做 1.05s 交叉淡化 + 反向推镜 + 闪白；日常帧零额外 pass。
- **UI 底材**：`#stage-bg` / `#stage-bg-next` 双层 0.6s 交叉淡入；同一底材路径只更新 boss 滤镜（`data-boss`），不重播淡入。
- `prefers-reduced-motion`：直接切换/闪白，不做淡化。

### 3.7 性能与降级参数

- 3D 内部渲染分辨率与 CSS 尺寸分离：CSS 始终铺满 450×600；渲染上限 40fps、pixelRatio 1；对 2D 弹幕层无额外 Canvas 开销。
- 真实 PBR 贴图 36 张 512×512（合计 ≤2.5MiB）在启动期异步预载，decode 后按 kind 缓存复用；不改变单帧 draw 链（后处理 pass 数不变），预载失败不阻塞启动。

| 参数 | 含义 |
|------|------|
| `?bgscale=0.5~1` | 内部 3D 渲染分辨率缩放（默认 1，CSS 仍铺满） |
| `?bgshadow=256~1024` | 阴影图尺寸（默认 1024，clamp 到范围内） |
| `?no3dleft=1` | 跳过左侧 `StageBackground` WebGL 上下文（版面 3D 启用时该层本就不渲染，画面不变） |
| `?bg2d=1` | 强制 2D 绘卷兜底（功能验证用） |
| `?bgpost=0` | 跳过泛光/色调后处理（仅诊断，会改变观感） |

### 3.8 失败兜底

- 后处理初始化异常或 `?bgpost=0` → 直出渲染（`_postOk=false`），场景仍运行。
- 真实 PBR 贴图逐类独立兜底：`albedo`/`normal`/`rough` 三张中任一加载失败，该 kind 整体回退程序化材质；全部失败不影响场景构建与出画；预载 Promise 永不 reject。
- 3D 构造/场景构建失败、`setMode` 抛错或场景未 ready、运行期 `draw`/`update` 连续 2 次异常 → 销毁 3D、回退 2D 并保留当前 mode 重建；WebGL context lost 给 1500ms 恢复宽限，超时或恢复后重建失败 → 永久回退 2D（移除画布、丢弃上下文）。失败不阻塞主循环。

## 4. 2D 兜底（`js/bg/`）

### 4.1 场景数据契约（`js/bg/schema.js`）

```js
/** @typedef {{
 *   mode: string, stage: string,
 *   palette: { sky: [string,string], ink: string, accent: string, accent2: string,
 *              seal: string, glow: string, fog: string, boss?: object },
 *   plate: { scale?: number, swayX?: number, swayY?: number, wash?: string|null, tint?: string|null },
 *   layers: Array<{ atom: string, params?: object, animate?: boolean }>,
 *   particles: Array<{ kind: string, count: number, colors?: string[],
 *                      size?: [number,number], speed?: [number,number], drift?: number }>,
 *   fx: { vignette?: number, bottomFade?: number, topFade?: number, scanlines?: number, glitch?: number },
 * }} Scene2D */
```

- `layers` 从后到前绘制；`animate:false`（缺省）烘进静态缓存，`animate:true` 每帧绘制；`atom` 必须存在于共享 `ATOMS` 或该场景模块导出的 `atoms`。
- 原子签名统一 `(ctx, params, env) => void`；`env = { W,H,t,dt,rand,mat,tint,palette,stage,mode,plate }`：
  - `env.mat(name)` → 灰度素材图（`assets/bg/mat/*.avif`）；`env.tint(name,color,alpha?)` → 染色离屏 canvas（带缓存）；
  - `env.rand(seed)` → 按 mode 哈希的确定性随机；禁止 `Math.random`（不消费玩法种子流，也不可重现）；
  - `env.plate` → 当前 plate 的 `HTMLImageElement`（加载失败为 `null`）。
- `particles.kind` ∈ `paper/snow/petal/ember/coin/rain/bubble/binary/candy/leaf/spore/spark/scroll`，每项 `count ≤ 60`，同 seed 重建结果确定。
- `fx` 每项取值 0..1；plate/材质缺失时用 `palette.sky` 渐变 + 程序化原子兜底。`validateScene()` 校验 mode/stage/`palette.sky`/原子存在/粒子 kind 与 count/fx 范围，node 可直接运行。

### 4.2 渲染流程（`js/bg/renderer.js`）

1. `setMode(mode,{transition})`：解析场景与 plate 路径；保留上一场景静态层用于转场。
2. 静态缓存：`(450+64)×(600+64)` 离屏 canvas（OVERSCAN 32），依次绘制 `palette.sky` 渐变、plate（cover + `scale`，可叠 `wash`/`tint`）与 `animate:false` 层；plate onload 或材质就绪后重烘。
3. 每帧：按 `swayX`/`swayY` 正弦漂移 blit 静态层 → `animate:true` 层（从后到前）→ 粒子 → fx（上下压暗、暗角、扫描线、故障、转场闪）。
4. 转场（`TRANSITION_DUR=1.15s`）：上一场景静态层淡出 + 当前层轻微放大淡入 + 暖白闪。
5. 兜底与性能：plate 加载失败 → sky 渐变；材质缺失 → 程序化原子；原子绘制异常警告一次后跳过，不中断主循环；静态层每次切 mode 只合成一次，每帧只做漂移 blit + 动画层 + 粒子 + fx。

### 4.3 外围底材接线

- `index.html`：`.game-backdrop` 内 `#stage-bg` + `#stage-bg-next` 两层（`aria-hidden`）；`battle-print.avif` 在 `.game-backdrop` 上作兜底。
- CSS：`.stage-bg` 绝对铺满、`opacity:0`、`transition: opacity .6s cubic-bezier(0.22,1,0.36,1)`；`.has-bg{opacity:1}`；`.stage-bg-next{z-index:0}`；`[data-boss="1"]` 略提饱和/对比。
- `chapterFlow.startChapter`：`game.playBg.setMode(bgMode,{transition})` + `applyStageBackdrop(bgMode,{boss})`；左侧 `background.setMode` 仅在版面 3D 未启用时调用。同底材路径只更新 boss 滤镜；`preloadStageBackdrop(mode)` 可预热下一面。
- 加载失败：目标层不加 `has-bg`，保留当前可见层；减少动态效果时直接切换无过渡。

### 4.4 失败兜底

- 素材/plate/底材加载失败 → 纯色/渐变/上一层兜底，仍可玩、不报错。
- 3D 运行期失败后 `_fallback2d()` 进入的 2D 路径与 `?bg2d=1` 强制路径同一实现。

## 5. 分面 brief

> 21 mode = 10 stage × mid/boss + `patrol` 单 mode；`ex_mid`/`ex_boss` 与 A 线共用章节结构、素材独立。细节以 `js/bg3d/scenes/<stage>.js` 为准。

| stage | mid 视觉母题 | boss 升级 |
|-------|--------------|-----------|
| `s1` 维基外围·零散草稿 | 镜面浅水上的无限鸟居回廊、暖灯笼、巨月、悬浮绘卷；草稿纸雪、萤火、薄雾 | 朱红鸟居点亮、赤月齿轮、天空倒影回廊、更多金色尘埃 |
| `s2` 编辑日常·审核冲突 | 冰封审核圣殿、六角电路墙与冻原；雪/冰晶/冷雾、数据流条 | 巨眼张开、墙缝雷光脉冲、悬浮之眼巡天 |
| `s3` 分歧的十字路口 | 虚空双色神殿、悬空石道、左右 A/B 巨门；左冷右暖落叶与火花分飘 | 巨门全开、双色气流对撞、倒影第三门 |
| `patrol` 中立拦截·404 | 雨夜荒原监视塔、旋转探照灯、漂浮 404 全息；红雨、故障扫描带 | —（单 mode：Boss 章节复用同一场景，无独立升级视图） |
| `a4` 门百梁·方尖碑推销 | 金箔集市、方尖碑阵列与推销巨门；金币/票据雨、促销光柱 | 倒悬方尖碑转亮、VIP 金匾、票券风暴 |
| `a5` 署名权争夺 | 蓝粉镜像神社浮岛、署名巨卷；双向涡旋的卷轴/羽毛/花瓣 | 双岛互旋、天降巨大署名封印、镜面碎裂 |
| `a6` 一美个·哈机密乐园崩坏 | 糖粉崩坏乐园、倒置摩天轮与融化糖果；糖纸/气球/锈屑 | 摩天轮失控倾斜、糖衣剥落露黑铁、气球爆裂 |
| `b4` 赌人时尚·独轮创车 | 血红隧道、巨轮与荆棘、雨湿血水；火星、纸钱龙卷 | 巨轮爬升加速、荆棘暴长、倒转轮与血色光柱 |
| `b5` 棍电噢哆·推退辩论 | 霓虹雨巷、灯笼串与积水；雨丝、涟漪、灯影摇曳 | 招牌脱离墙体全亮、仰拍「世界第一等」大招牌、霓虹故障闪 |
| `b6` 拉斯特神炫·虾油风油精终局 | 毒雾王座、玻璃宝瓶与宝塔防御塔；毒雾/孢子/绿光脉动 | 宝瓶碎裂悬浮、倒悬塔群、绿色巨眼 |
| `ex` EX 键政覆写 | 数据门、页面风暴与服务器碑林；二进制雨、故障带、数据火花 | 门崩解为两半、全屏覆写、无尽数据回廊 |

## 6. 素材与处理规范

- **授权**：仅公有领域/CC0（Met `isPublicDomain:true`、CMA `share_license_status:"CC0"`、Wikimedia `PD-old`/`PD` 元数据为证据；3D 材质贴图取自 ambientCG 的 CC0 1.0 素材，授权依据 <https://ambientcg.com/license>）；不使用 AI 生成图、聚合站/Stock/「免费商用」、东方原作素材与同人图。
- **来源记录**：每个源记录作品名、作者、年代、馆藏号、来源页 URL、图片 URL、许可证与证据文件；[`assets/NOTICE.md`](../assets/NOTICE.md) 为可读总表，`tools/bg-assets/sources.json` 与 `tools/bg3d-textures/sources.json` 为机器可读权威。源图与许可证证据不随仓库分发。
- **输出清单**：

| 路径 | 规格 | 用途 |
|------|------|------|
| `assets/bg/scene/<stage>.avif` | 900×1200 竖幅，中心压暗/低频，无高对比内容、人脸、文字 | 版面绘卷 plate（`PLAYFIELD_BG_TEX`；3D 中作 Billboard 裁片） |
| `assets/bg/backdrop/<stage>.avif` | 1600×1000，左右压暗、印刷质感 | 外围舞台底材（`STAGE_BACKDROP`） |
| `assets/bg/mat/{gold,washi,ink}.avif` | 512×512 不透明，金箔底纹/和纸纤维/墨晕 | 2D 原子与 3D 表面材质 |
| `assets/bg/mat/{wave,mist,cloud,grass,plum}.avif` | 1024×512 RGBA 灰度透明（白=不透明） | 浪/雾/云/草/梅剪影 |
| `assets/bg/tex/<kind>-{albedo,normal,rough}.avif` | 512×512 ×36（12 kind × 3 通道）；albedo sRGB 灰度、normal 为 NormalGL 非颜色、rough 为灰度非颜色；单文件 ≤80KB | 版面 3D 舞台真实照片 PBR 材质（`materialTextureSet`，未就绪/失败回退程序化） |

- `<stage>` = `s1,s2,s3,patrol,a4,a5,a6,b4,b5,b6,ex`；mid/boss 共用 plate 与 backdrop，boss 观感差异由运行时调色与场景升级产生，不另存素材。
- `<kind>` = `wood,lacquer,stone,granite,metal,rust,gold,asphalt,paper,ceramic,glass,fabric`（12 类，各 3 通道）。
- **预算**：版面 plate 中心 60% 亮度均值 ≤14%（V），外围底材整体均值 ≤18% 且左右各 22% 宽度额外压暗；单 plate ≤120KB、单 backdrop ≤220KB；3D 材质贴图单文件 ≤80KB（81920B）、36 文件合计 ≤2.5MiB，且必须全部可解码为 512×512 AVIF；必须检查 AVIF 实际解码效果。
- **处理基调**：绘画 → 裁切取景 → 色阶/双色调映射到该面主色 → 压暗 + 暗角 + 和纸纤维/颗粒 → 中心低频化；保留笔触与金箔/墨韵，不描摹原作角色，避免可辨识宗教造像（雷神面部避开或裁掉）；外围可保留屏风折痕/装裱边作印刷质感。
- **处理脚本**：`tools/bg-assets/fetch-sources.sh`（抓取 + 许可证 API 记录）与 `tools/bg-assets/build-assets.sh`（ImageMagick/avifenc 全量命令）；素材清单 `tools/bg-assets/sources.json`。3D 材质贴图：`tools/bg3d-textures/fetch-sources.sh`（下载 ambientCG 1K-JPG 源包 + CC0 证据）与 `tools/bg3d-textures/build-textures.sh`（ImageMagick/avifenc 生成 36 张 AVIF + 预算校验 + 复核联系表），清单 `tools/bg3d-textures/sources.json`。

## 7. 验证方法

- **自动测试**：`npm test` 内的 `test/cases-bg3d.js`（21 builder/镜头导演互异与 `u>1` 稳定/场景源码无 `Math.random`/`Date.now`/无裸 THREE 与 Lambert/kit API/层叠 CSS/过渡结构/context lost 宽限/真实 PBR 贴图）：36 张 `assets/bg/tex` 贴图存在、非空、AVIF 可解码、单文件与总量预算，`preloadMaterialTextures()` 在 node 下 resolve 且 `materialTexturesPending()` 归零，`stage3d` 晚到重建与 `preloadPlayfieldBg` 预载装配；`test/cases-bg-schema.js`（schema/原子/粒子/plate 与 backdrop 路径/材质）。
- **截图对比**：每面 mid/boss 拍 450×600 版面与全屏（含外围底材），与改动前 baseline 并排（无历史 baseline 时先自建留档），逐项记录已匹配/差距/下一改动；检查 HUD 与题字遮挡、亮弹幕可辨性、移动端横屏裁切。材质项：before/after 用同一 harness（harness 未入库；缺失时重建或跳过，不作为验收下限）、固定 2.0s 预热与 `transition:false` 逐 mode 拍 450×600 并算 RMSE，按 100% 局部裁切目检真实材质细节与 UV 拉伸/接缝错位/闪烁/纯色丢失，另在真实游戏入口 844×390 横屏抽查 HUD 与可读性。
- **降级路径抽查**：`?bg2d=1` 强制 2D、`?bgpost=0` 后处理直出、`?no3dleft=1`、拦截 plate/backdrop 请求、拦截 `assets/bg/tex/*.avif`（404）确认逐类回退程序化材质且预载不阻塞启动、用 `WEBGL_lose_context` 触发 context lost 与恢复超时；必须通过真实运行路径验证，不能只靠单测。另抓转场中帧，确认 3D 快照淡化与 UI 双层底材淡入及减少动态效果下的退化路径。
- 证据目录与参考图路径（未入库，clone 后不存在）见 [`local-environment.md`](./local-environment.md)（⚠️）。
