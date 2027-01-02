# UI 视觉与音频（UI / Visual / Audio）

> 状态：现行 UI、视觉与音频契约（随代码更新）

范围：菜单与界面、HUD、暂停/结算、场景转场、素材与音频的视觉／交互规则。玩法与输入见 [gameplay.md](./gameplay.md)，布局硬约束与状态机见 [architecture.md](./architecture.md)，关卡版面背景见 [level-backgrounds.md](./level-backgrounds.md)，测试入口见 [testing.md](./testing.md)；数值与文案以 `js/config.js` 为准。本文只写「做什么、验什么」，不重复数据契约。

## 1. 验收流程（硬性）

- **先看再做**：每轮 UI 工作由主代理亲自查看当前游戏实拍截图与命名参考图后再写规划，不得先凭代码或文字印象设计。
- **每轮对照**：将实际 PNG 同时与命名参考图及改动前的 matched-state baseline 对照，逐项记录已匹配、观察到的差距与下一项改动。
- **无参考图/无历史 baseline 时**：以当前运行构建自建 matched-state baseline 并留档到证据目录，对比流程照旧执行，不因缺参考图跳过验收。
- **交付前复检**：主代理再次亲自并排对比实际游戏截图与参考图，报告已匹配项、观察到的差距与实测边界；发现明显不相似自动修订并重跑，不要求用户重新描述显而易见的缺口。
- **禁止错位举证**：评审写出具体文件；不得用菜单构图证明战斗相似度。
- **真实运行时**：在改动后的真实构建上启动运行时（版本/构建号对应本次改动），确认入口路由、必需资源失败后的真实报错/重新加载流程与 ready 状态。
- **分辨率清单**：`1365x900`、`1264x625`、`844x390`、`667x375`、`568x320`；`390x844` 只采集竖屏旋转引导，不采集竖屏战斗 HUD。
- **视觉证据与行为证据分开**：截图只证明构图、色彩、纹理、字形、层级与可见状态；动画、时序、数据、输入、触控、恢复与素材身份必须通过真实运行路径验证。测试通过、PNG 存在或矩形检查单独都不能证明相似度或触控交互。
- **画布契约**：保持原生 canvas `450x600` 与现有数据／输入契约（硬约束见 [architecture.md](./architecture.md)）；比较实际 CSS canvas 的 x/y/width/height 与三分区、响应式几何相对基线，允许子像素误差，不把 CSS 显示尺寸强行设为 `450x600`。
- **信息落点**：参考图与证据目录见 [local-environment.md](./local-environment.md)（⚠️ 原提交者机器专属、未入库，clone 后不存在），正文不写机器路径；最终截图与对比报告留档到证据目录直到用户确认。
- **验证范围**：改动类型对应的最小验证见 [AGENTS.md](../AGENTS.md)「变更路径 → 最小验证 / 文档动作」；本文规定其中 UI 实拍对比部分。
- 交付时提供启动方式（命令）与入口路由；预览地址仅当次验收用，不作为交付物。视觉认可与运行验证分别记录，未获认可不自动提交或更新 PR。

## 2. 素材规则

- 简单 SVG／CSS 达不到目标视觉效果时一律使用图片资产（生成或已有授权素材）；不反复堆叠渐变、滤镜、随机 SVG 图形模拟复杂材质。
- 分工：图片负责材质、剪影与装饰；CSS 负责布局、响应式与交互状态；真实文字、读数与控件保持可访问 DOM。
- 运行时图片一律 AVIF，来源／加工记录在 [`assets/NOTICE.md`](../assets/NOTICE.md)；实拍验证裁切与可读性；无 jpg/png 位图 runtime fallback。
- AVIF 由 `tools/to-avif.mjs`／`tools/to-avif.sh` 导出，源图与处理脚本不进入运行时。
- 素材身份（AI 生成／博物馆 CC0 加工／程序绘制）按 [`assets/NOTICE.md`](../assets/NOTICE.md) 的记录核实，不能从截图推断。
- 立绘：仅 `PORTRAIT_PATHS` 登记且文件存在时显示，否则隐藏（`PORTRAIT_HIDDEN_OK`）；新增角色有图进 `PORTRAIT_PATHS`、无图进 `PORTRAIT_HIDDEN_OK`，补图后从 `PORTRAIT_HIDDEN_OK` 移除，禁止借他人立绘。
- Boss：专用图登记 `DEDICATED_BOSS_BY_KIND`；暂缺时进 `PLACEHOLDER_BOSS_SPRITES`（`null` = 几何绘制），未知 kind 禁止静默回落到默认脸；暂借他角图必须在代码注释写明借图来源，补图后移入专用表并删除占位项。

### 2.1 UI 层资产清单

| 资产 | 用途 |
|------|------|
| `assets/bg/menu-washi.avif` | 主菜单满幅纸墨底材 |
| `assets/bg/difficulty-cathedral.avif` | 难度选择屏底材（自机页复用） |
| `assets/bg/settings-ink.avif` | 设置页与次级界面底材 |
| `assets/bg/battle-print.avif` | 战斗外围印刷底材 |
| `assets/ui/loading-bg.avif` | 开屏暗色幻想底 |
| `assets/ui/loading.avif` | 加载黑带与氛围层材质 |
| `assets/ui/petals-scroll.avif` | 加载落花无缝纹理 |
| `assets/ui/pause-vine.avif` | 暂停／确认菜单藤蔓装饰 |
| `assets/ui/tendency-plate.avif` | 版面内 A/B 倾向条底衬 |
| `assets/ui/scene-wipe-mask.avif` | 场景转场四片 alpha 遮罩 |
| `assets/ui/player-placeholder.svg` | 自机选择占位剪影（CSS 分别着色） |
| `assets/bg/backdrop/<stage>.avif` | 每面战斗外围舞台底材（见 [level-backgrounds.md](./level-backgrounds.md)） |

UI／底材／倾向条图片全部在启动期作为必需资源预载；任一失败 = 启动失败（错误 + 重新加载），不提供纯色/矩形后备，也不允许带病进入。

## 3. 主菜单 / 开屏加载

- 主菜单使用 `menu-washi.avif` 满幅底材；标题为逐字 DOM 排版：五字大小／上下错位，「棍維」「何意味」异色；`lang="ja"` 与完整可访问名称不变，日文字形优先。
- 十项导航统一左对齐，仅以分组发丝线与留白分层，不逐组缩进；选中项 = 朱红文字 + 金笔锋下划线 + 菱形朱印。
- 首次进入与返回菜单可跳过的分层入场，按 `data-menu-layer` 顺序（far → ornament → portrait → title → nav）逐层播放；跳过输入只结束演出并保留最后入口；`prefers-reduced-motion` 直接呈现。
- 开屏为满幅暗色幻想底 + 中央黑带 + 右下真实进度角；落花只在右下加载角的局部盒内由 `loadingPetals.js` 跟随真实进度调速（0–15% 慢启动、15–85% 加速、85–100% 减速），错误状态暂停，减少动态效果时静态呈现，初始化失败不阻塞加载。
- 加载层在全部必需启动工作成功完成后才同步移除（`dismissLoadScreen`），不得提前移除；失败时保留错误状态与重新加载入口。
- 必需画面资源失败给黑带下的暗色错误面板，只提供「重新加载」并说明中文原因，不提供「继续进入」；窄屏按钮保持 44px 命中区。游戏首帧启动失败会停止已初始化游戏，运行期画面失败则显示全屏致命错误并停机。
- 主菜单人物为明确占位（纸面剪影 + 「立绘占位」朱签），到位前不伪造立绘。
- 版本徽标由 `js/version.js` 注入所有 `[data-app-version]` 节点，不在 HTML 写死，避免与 `VERSION_NAME` 漂移。

## 4. 模式 / 难度 / 自机选择屏

- 底材：难度页 `difficulty-cathedral.avif`，自机页复用；与主菜单 `menu-washi.avif`、设置页 `settings-ink.avif` 互不复用。
- 难度斜向序列：`_highlightDiff` 更新各项相对焦点偏移（`--rank-x`／`--rank-y`／`--rank-opacity`）；移动、渐隐与黑带旋转统一 300ms `cubic-bezier(0.22, 1, 0.36, 1)`，选中项居中；`prefers-reduced-motion` 立即定位。
- 难度焦点黑带是独立装饰层，中心不随选项平移，仅按 Easy／Normal／Hard／Lunatic 依次 −12°／−4°／+4°／+12° 旋转；文字用 JS 计算的带单位偏移沿斜线移动。
- 导航集合只含真实难度；键盘返回仍走 X/Esc，触屏在左上角提供独立返回键（不计入难度导航集合）。模式支持上下／左右切换，Nomiss 位于难度前；触屏两段式焦点/确认见 [architecture.md](./architecture.md)。
- 自机页黑带同样跟随真实文字盒与 `ResizeObserver` 尺寸；自机占位剪影由 `player-placeholder.svg` 遮罩着色（淡青／淡紫），不使用角色图。
- EX 单项黑带高度跟随实际文案换行高度，并上下各留 12px；`ResizeObserver` 忽略隐藏页的零高度，返回目标页 active 后同步测量再捕获转场终态，避免过渡带变细后回弹；常规四档维持既定黑带尺寸与旋转角度。
- 选择页转场为独立三层：`#app` 下固定背景 z0、唯一过渡黑带 z1、两页透明内容 z2（模式列表也属内容层）；黑带外框只插值中心与宽高，内层独立 rotate，目标角度在初始化时关闭 CSS transition 后测量。
- 前进先 360ms 闪三次，闪烁期间可取消；改变方向后采样当前 computed 几何并移向另一端点；generation 防止旧动画取消时提前收尾；`prefers-reduced-motion` 直接切换。
- 连续导航：前进途中继续确认当前目标页选项，返回途中继续返回上一层，方向键作用于正在抵达的页面；按住重复事件不跨页；衔接时采样当前内容与黑带的 computed 状态作为下一段首帧；旧页面内容随页面退出清理，不克隆为屏幕固定文字副本，不排队等待完成；确认闪烁期间再次确认会结束闪烁并进入移动阶段；自机确认与 game 场景转场只触发一次。
- 连续导航的 snapshot 只替换本次播放首帧，不覆盖 segment 的真实 start/end；反向时回到真实页面几何，避免难度黑带停在历史中间位置后跳回。

## 5. 次级界面

练习／回放／Manual／History／Ranking／Stage Select／Settings 统一为东方原作式无面板布局：

- 满幅暗色底材、内容贴背景左下，不使用居中的 `.th-panel` 盒子；底材复用 `settings-ink.avif`（Stage Select 用 `difficulty-cathedral.avif`，仅改切图焦点）。
- 七屏共用同一套 `--plain-*` 变量与布局，各屏只调整 `--plain-bg-pos`（底材切图焦点）；标题为白字 + 灰色菱形前缀。
- 文字／控件为白—灰—黑单色：白为默认，灰为次级信息，黑用于勾选／选中／悬浮的反白反馈。
- 设置页双列：标签在左、控件在右；列表（回放／History／Ranking）只用发丝线分行；Stage Select 为无卡片细线网格。
- 排行榜行：桌面显示日期与「用时 mm:ss」；窄屏隐藏玩家／路线／日期，保留分数与用时；`cheat` 为 true 时显示「作弊」徽标（`rankingScreen.js`、`css/secondary.css`）。
- 交互统一 `--plain-ease` 阻尼缓动（行／按钮位移与反白、界面入场轻微上浮）；`prefers-reduced-motion` 直接呈现；触屏横屏（0.5 视口）整体放大一档字号与控件。
- 次级屏样式位于 `css/secondary.css`，`index.html` 按静态顺序加载各职责样式；不设导航快捷键常驻提示，Manual 操作说明与录像保存状态反馈保留。设置控件顺序由 DOM 元数据供导航与保存共用，真实焦点与选中项一致。

## 6. 战斗内 HUD / 立绘 / Boss

- `hud.js` 消费真实状态并按变化更新：Lives／Bomb 资源格上限以 `BALANCE.maxLives/maxBombs` 为准，完整数量及超出部分另显；Edit 为真实 0–100；Combo 在版面内显示连击数、倍率、剩余窗口秒数与进度条，HUD 同步主读数；前三面底部绘制 A/B 倾向条。
- 难度与 Replay／Nomiss／Practice／Stage 标识分开；全视口直接显示完整整数分数（不缩略），滚动缓动 `stepScoreRoll` 仅对局中，暂停时对齐真值，数据层始终用 `game.score`。
- 移动端触屏横屏三栏独立分配动作区与 HUD 栏：默认左栏底部为 `Bomb`／`Item`／`低速` 拇指区、顶角独立 `暂停`，竖排标题作为暗色背景衬底；支持在 Settings 切换「左手按键／右手按键」整栏镜像与「紧凑／标准／大号」尺寸预设，按键按 `0.5` 视口换算保持达标物理点击区。暂停／结算等叠加层位于左右栏之上，打开期间隐藏触控按钮并禁用命中；HUD 栏约束最大宽度且按内容自然纵向排布（贴近版面一侧），不随超宽或高屏视口拉长。`Item` 实时呈现编辑度进度条与满槽高亮，`Bomb` 实时呈现余量／消耗、不可用视觉态（禁用不设原生 `disabled`，避免决死窗丢输入）与决死紧急提示态，`低速` 按住强化高亮。
- 版面画布无边框、Letter 卡版面内右上叠加、Boss ENEMY 标记贴底、HUD 详情横屏始终展开等布局硬约束见 [architecture.md](./architecture.md)；HUD 内部尺寸可按层级调整，但须实拍检查溢出、裁切与移动操作。
- 战斗外围使用 `battle-print.avif`，由 `.game-backdrop` CSS 加载，不叠加 SVG 噪声或纹章；每面外围底材见 [level-backgrounds.md](./level-backgrounds.md)。
- 倾向条底衬 `tendency-plate.avif` 由 `js/gameDraw.js` 绘制，是启动期必需资源；缺图即报错，不做纯色后备。
- Boss 环形血条显示值按逻辑帧缓动（掉血即时、回血/换阶段平滑），仅影响绘制，不改真实 HP（`gameCombat.js stepBossHpShow`、`draw/enemyDraw.js`）。
- 弹幕贴图保留同一实例的相对尺寸覆盖：如 large `16×16` 相对默认 `32×32` 减半，含光晕和中心偏移一起缩放，不改判定半径；敌机本体显式消费入场透明度，已有自机透明度不重复相乘。
- 同一路径的精灵别名共享图片与完成通知，重复预热不重复等待；失败别名必须结束等待并报告启动失败，不能借用其它角色素材或带病继续。
- 战斗 HUD 与暂停/结算界面以当前视觉为基线：后续优先边界验证、回归与审查，改动走 PR，不主动重开整体风格迭代。
- 立绘／Boss 的显示与占位策略见 §2；HUD 与版面绘制实现为 `js/hud.js`、`js/gameDraw.js`。

## 7. 暂停 / 结算 / 续关

- 暂停菜单位于画布左下，选项错落排列；`pause-vine.avif` 为透明藤蔓，轻摆装饰不参与命中，确认菜单同样使用该装饰；选中项短促抖动，`prefers-reduced-motion` 停用。
- 暂停入场：遮罩模糊 240ms、菜单位移淡入 280ms；默认选中不抖动，仅切换选项时触发 140ms 小幅多方向抖动，最大平移 2.2px；减少动态效果时即时呈现。
- 解除暂停由 Esc 与继续按钮共用 280ms 退场：菜单淡出位移、遮罩恢复清晰后恢复游戏；减少动态效果时立即恢复。
- 主菜单、重试、结算、续关经统一输入入口进入二次确认，默认「否」，Esc／否恢复原选项；继续、设置、保存录像不二次确认；转场锁定重复输入，真实动作仅在选择「是」后执行。
- 确认按钮中文「是／否」在上，英文「Yes Yes Yes／No No No」作为下方小字。
- 结算主区直接读取实际得分、难度与章节；练习完成的 Perfect 标记从章结束结果传入，不解析显示正文；完整结算正文默认显示、无折叠控件；窄屏统计区保留 68px 阅读高度并可滚动，面板滚动保证操作可达。
- 结局对话中退出补交失败时，在弹层保留成绩和原因，提供「重试保存并退出」和「放弃成绩并退出」；二次确认默认「否」。

## 8. 场景转场

- 先把下一场景的实际目标背景固定为覆盖层，再播放转场；四个面片复用原创 `scene-wipe-mask.avif` 合成 Alpha。遮罩只控制透明度、不是可见过渡背景，过渡期间实际可见图像始终来自下一场景背景。
- 契约：面片按 3×12 比例，无额外尖头裁剪或宽度补偿；每片 30 帧，0/5/10/15 帧错峰，以 `t²` 插值，各阶段 750ms。
- `scene-wipe-mask.avif` 为启动期必需资源；转场不等待、无矩形后备。
- 主页返回以 `T-t` 反向采样；选择页往返无 hold／祈祷提示；只有进入 game 保留 1500ms 停留。
- `Game.start(opts, { deferLoop: true })` 准备首帧后冻结计时，揭示完成才启动循环；减少动态效果直接切换。
- 导航只确定目标页，`sceneCurtain.js` 与 `selectionMotion.js` 各自负责演出采样、取消与清理，页面只激活一次。遮罩准备失败时清理演出层，保留来源页画面但锁定操作，显示错误并仅允许重新加载；旋转屏幕不能解除锁定，不使用矩形后备。
- 采样依据（TH20 逆向，⚠️ 原提交者机器/未入库）见 [local-environment.md](./local-environment.md)；素材来源见 [`assets/NOTICE.md`](../assets/NOTICE.md)。

## 9. 音频

- BGM：`assets/bgm/*.ogg`，经 `AUDIO_FILE_MAP` 与 `trackForStage(stageId, isBoss)` 选择曲目。
- BGM 按需解码并只缓存最近两首（`AUDIO_CACHE_LIMIT=2`），不在启动时整库预解码。
- SFX：`assets/sfx/*.flac` 共 10 个（确认／取消／选择／暂停／擦弹／自机弹 A·B／敌弹 A·B·C），由 `tools/sfx-assets/` 生成；`SFX_FILE_MAP` 启动预解码，SFX 总线 `sfxGain=0.9`。
- 音效样本在首次输入早于解码时本次静音并补载，不阻塞输入；预解码失败不阻塞启动。
- 高频触发：`sfx('shot')` 轮换 A/B；`enemyShot(type)` 按弹种分档并 110ms 节流；擦弹沿用 45ms 节流；bomb/hit/dead 等仍为 WebAudio 实时合成。
- 暂停音旋律使用「114514」主题动机（1 1 4 5 1 4）。
- 停止或切换曲目后，先前仍在下载、解码或等待手势的曲目不能重新开始播放；正常淡出仍保留。
- 声学依据、规格与自检见 [`tools/sfx-assets/README.md`](../tools/sfx-assets/README.md)；素材授权见 [`assets/NOTICE.md`](../assets/NOTICE.md)。

## 10. 玩家可见文案红线

版本说明、修复列表、开发备注、PR/commit 摘要等只写在 Git／文档／发布说明里。**禁止**塞进：章标题 banner、结算条、面间过渡诗、`MANUAL_CHAPTERS`、对话、flash 提示、HUD 常驻文案、暂停／结果 overlay 等玩家可见文案。

## 11. 关卡版面背景

版面背景是唯一的 3D 深入舞台（PBR 材质、程序化 IBL、实时阴影、体积光／雾、HDR 后处理与每关独立镜头导演），没有 2D/简化回退；失败只报错并可重新加载。关卡以绘卷裁片、印版和地标动作区分道中与 Boss；全幅调色只作用于 3D 层，不改变弹幕与 HUD 颜色。道中近景应能从镜头旁掠过，中 Boss 时收稳，后续道中再起速，Boss 登场后让出弹幕视野。镜头移动时，景物明暗应随场景连续变化，不能出现固定在版面中央的暗块。平面画布与 3D 层的叠放、场景数据、外围底材、调试入口与设计分面见 [level-backgrounds.md](./level-backgrounds.md)；素材来源与授权见 [`assets/NOTICE.md`](../assets/NOTICE.md)。

## 12. 常见改动落点

| 改动面 | 主要文件 |
|--------|----------|
| 主菜单／选择屏／次级界面布局与交互 | `css/menu.css` / `selection.css` / `secondary.css` + `index.html` + `js/ui.js`、`practiceForm.js`、`settingsForm.js` |
| 菜单焦点、按住重复与音效 | `js/menuNav.js` / `js/menuRepeat.js` + `js/ui.js` |
| HUD 数字、资源格、倾向条 | `js/hud.js` + `js/gameDraw.js` + `css/style.css` / `battle-layout.css` |
| 暂停／结算／续关 overlay | `js/gameOverlay.js` + `js/scoreRanking.js` + `index.html` + `css/overlay.css` |
| 场景转场 | `js/sceneCurtain.js` / `selectionMotion.js` + `css/interstitials.css` + `assets/ui/scene-wipe-mask.avif`；`ui.js` 负责页面决策与激活 |
| 主菜单／设置／倾向条底材 | `css/menu.css` + `css/secondary.css` + `assets/bg/*`、`assets/ui/tendency-plate.avif` + `js/gameDraw.js` + [`assets/NOTICE.md`](../assets/NOTICE.md) |
| 开屏与加载落花 | `js/loadingPetals.js` + `index.html` + `css/shell.css` |
| UI／战斗音效 | `tools/sfx-assets/` + `assets/sfx/*.flac` + `js/audio.js`（`SFX_FILE_MAP`）+ [`assets/NOTICE.md`](../assets/NOTICE.md) |
| BGM | `js/audio.js`（`AUDIO_FILE_MAP` / `trackForStage`）+ `assets/bgm/*.ogg` + [`assets/NOTICE.md`](../assets/NOTICE.md) |
| 立绘／精灵 | `js/assets.js` / `js/sprites.js` + `assets/` + [`assets/NOTICE.md`](../assets/NOTICE.md) |

对应最小验证与必须同步的文档见 [AGENTS.md](../AGENTS.md) 映射表；表现变化须同步本文。
