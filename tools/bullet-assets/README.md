# 弹幕写实贴图管线（assets/bullets）

把原先程序化的扁平渐变弹幕替换为**写实/超写实贴图**：运行时按弹色 tint，
每种弹 1 次 `drawImage`。本目录是这条管线的可复现处理程序与素材清单；
源图 / 许可证证据 / 中间产物生成到 `.scratch/bullet-assets/`（未入库；clone 后不存在，运行 `fetch-sources.sh` 重建）。

## 1. 运行时契约

合成链路由 [`js/draw/bulletArt.js`](../../js/draw/bulletArt.js) 实现：

```
halo × 弹色（lighter 加色，globalAlpha 0.85，画在弹体后面）
  → 发光底衬 emissiveBase（用 body 的 alpha 作蒙版，填「中心高光→弹色」径向渐变）
  → body × 弹色（multiply）
  → body × 弹色 再 screen（提亮）
  → talisman-seal（唯一彩色层，不 tint）
  → hi × 高光色（screen，高光色向白偏移 55%）

各层权重按弹种微调（`bulletArt.js` 的 `COMPOSE_ALPHA`，`bullet_preview.py` 的 `render_sprite()` 同步复刻）：

| 弹种 | 底衬 α | body α | body screen α | 说明 |
|---|---|---|---|---|
| 默认（球类/激光/shot/option/bomb） | 0.62 | 0.88 | 0.28 | 柔和高光玻璃体，避免内部过暗 |
| `rice` | 0.55 | 0.92 | 0.18 | 金属米粒：更高材质对比、低底衬，保留暗腹与白热镜面 |
| `talisman` | 0.80 | 0.90 | 0.18 | 纸面为主，底衬托亮纸纤维 |
```

> 这条链路会随渲染端迭代。`bullet_preview.py` 的 `render_sprite()` / `render_laser()` 是 numpy 复刻，
> 用于生成审查图（`contact-sheet.png`）；**改渲染链路时两者要同步改**，
> 否则审查图与真实运行观感会漂移。资产本身只依赖 `body` / `hi` / `seal` / `halo`
> 的语义（灰度明暗层 + 高光层 + 彩色朱印 + 光晕），不依赖具体合成权重。

因此：

- `rice` 由渲染端强制固定黑白（白色 tint），不随弹色变化；擦弹态仍保留紫光反馈。资产本身仍是灰度材质，无需改动。
- `body` / `hi` 的 RGB **必须是灰度**（R=G=B），alpha 是弹体轮廓；
- `talisman-seal.avif` 是唯一保留彩色的叠加层（朱印），与 body/hi 同尺寸、像素配准；
- 全部 **straight alpha**（无白底、无色边）；
- `halo.avif` 为通用写实散景光晕（灰度 + alpha，满幅径向衰减）。

| 文件 | 画布 | 游戏内显示尺寸（逻辑 px） | 说明 |
|------|------|--------------------------|------|
| `dot.avif` / `dot-hi.avif` | 96×96 | 12 | 点弹，玻璃珠 |
| `rice.avif` / `rice-hi.avif` | 128×256 | 9×18（长轴=Y） | 抛光金属米粒（金箔/金块材质） |
| `talisman.avif` / `talisman-hi.avif` | 160×288 | 13×24（长轴=Y） | 和纸符 + 墨书 |
| `talisman-seal.avif` | 160×288 | 同上 | 朱印（唯一彩色层） |
| `medium.avif` / `medium-hi.avif` | 128×128 | 22 | 玻璃球 |
| `large.avif` / `large-hi.avif` | 224×224 | 40 | 大玻璃球 |
| `laser.avif` / `laser-hi.avif` | 160×640 | 宽 20 × 动态长度（长轴=Y；底=发射端，顶=尖端） | 体积光柱 |
| `shot.avif` / `shot-hi.avif` | 128×288 | 12×26（长轴=Y，顶=弹头） | 自机弹，等离子光针 |
| `option.avif` / `option-hi.avif` | 96×96 | 16 | 子机弹，小水晶珠 |
| `bomb.avif` / `bomb-hi.avif` | 320×320 | 50 | Bomb 追踪弹，大玻璃球 |
| `halo.avif` | 256×256 | 各弹 30–96 | 通用散景光晕 |

预算：单文件 ≤120KB，全部 ≤1.6MB（当前整包约 137KB）。
`body` 硬门槛为 **0.55–0.80**；激光特例 **0.50–0.95**。诊断与失败状态使用同一判定，越界退出 1。

预载契约：`getBulletArtPaths()` 的 20 个文件（9 种 body/hi + `talisman-seal.avif` +
`halo.avif`）全部是启动必需项；`preloadBulletArt()` 任一失败即 reject，启动流程按
「启动失败」处理（报错 + 重新加载）并可重试。渲染端只走贴图 sprite，无程序化回退。

## 2. 素材（只用 Public Domain / CC0）

机器可读清单：[`sources.json`](./sources.json)；许可证证据由 `fetch-sources.sh` 落到
`.scratch/bullet-assets/licenses/<key>.json`（未入库；clone 后不存在）（Wikimedia `imageinfo` extmetadata /
Met Open Access 对象 JSON / NASA images-api 元数据）。

| key | 来源 | license | 用途 |
|-----|------|---------|------|
| `nebula-carina` | NASA/ESA/CSA/STScI，JWST "Cosmic Cliffs" Carina Nebula | Public Domain (NASA) | 球体内部折射星云 |
| `nebula-orion` | NASA/JPL-Caltech，Orion Nebula in Infrared | Public Domain (NASA) | 球体内部第二环境 |
| `stars-omega` | NASA/JPL-Caltech/UCLA，Omega Centauri | Public Domain (NASA) | 内部星点/微光 |
| `paper-washi` | The Met Open Access 53228《Splashed-Ink Landscape》 | Public Domain (Met) | 符纸纤维/霉斑/皱褶 |
| `washi-card` | Wikimedia Commons《Tsunodaishi Myohoji》 | Public domain | 和纸卡片实拍（纸质感参考） |
| `reifu` | Wikimedia Commons《Chintaku Reifu（鎮宅霊符）》1915 | Public domain | 符箓篆书结构参考 |
| `calligraphy` | Wikimedia Commons / Cleveland 2003.353 月山道宗行草书 | CC0 1.0 | 符纸上的真实毛笔墨书 |
| `paper-texture` | Wikimedia Commons《Texture paper》 | Public domain | 纸纤维高频 |
| `bokeh-color` | Wikimedia Commons《Christmas Lights Bokeh Effect (Unsplash)》 | CC0 1.0 | halo 散景光斑 / 气泡高光 |
| `bokeh-soft` | Wikimedia Commons《Lights-dark-abstract-bokeh》 | CC0 1.0 | halo 大气光斑 |
| `sparkler` | Wikimedia Commons《Mumbai sparkler (Unsplash)》 | CC0 1.0 | laser/shot 火花颗粒 |
| `lightpainting` | Wikimedia Commons《Light Painting with Sparkler…(Unsplash)》 | CC0 1.0 | laser/shot 长曝光光带 |
| `seal-red` | Wikimedia Commons《Konofumiwokaritemimuhito》（伴信友藏书印） | Public domain | 朱印（talisman-seal） |
| `gold-nugget` | Wikimedia Commons《GoldNuggetUSGOV》USGS 金块微距 | Public domain | 金米弹：金表面结晶/划痕微纹理 |
| `gold-leaf` | The Met Open Access 44918《Rough Waves》金箔屏风 | Public Domain (Met) | 金米弹：金箔纵向箔纹/拉丝微纹理 |

授权合规：以上均为公有领域 / CC0（Wikimedia Commons、Met Open Access、NASA
Media Usage Guidelines）。**不使用** CC-BY / CC-BY-SA、stock 聚合站或来源不明素材。
素材随仓库分发不等于 GPL 授权，复用时请自行核对原始来源与许可。

## 3. 用法

```bash
# 1) 按锁定来源下载与核验；普通运行不更新 sources.json
bash tools/bullet-assets/fetch-sources.sh
# 显式刷新来源时才同时更新来源、内容标识和证据
bash tools/bullet-assets/fetch-sources.sh --refresh

# 2) 生成 assets/bullets/*.avif + 审查图
python3 tools/bullet-assets/build-bullets.py

# 只重建部分弹种 / 跳过 AVIF 编码只看审查图
python3 tools/bullet-assets/build-bullets.py --only dot,large
python3 tools/bullet-assets/build-bullets.py --skip-encode

# 已编码后仅重画审查图
python3 tools/bullet-assets/build-bullets.py --sheet-only

# 顺便复制一套到 .scratch/bullet-assets/work/preview/（未入库；真实浏览器预览：
#   index.html?bulletartdir=/.scratch/bullet-assets/work/preview/
#   预览目录必须含全部 20 个必需贴图；缺任一张即启动预载失败，不回退程序化绘制）
python3 tools/bullet-assets/build-bullets.py --preview
```

依赖：`python3`（numpy、Pillow）、`avifenc`（libavif，需带 alpha 支持）、`magick`
（可选，仅用于证据哈希清单里的像素尺寸）。输出：

- `assets/bullets/*.avif`（运行时资产，入库）
- `.scratch/bullet-assets/work/`（中间层 PNG，未入库；clone 后不存在，运行脚本重建）
- 本地审查图 `contact-sheet.png`（路径见 `docs/local-environment.md`，不入库）

`build-bullets.py` 内置契约自检（尺寸、灰度、alpha 边距、亮度、体积），失败即退出码 1。

- `build-bullets.py` 负责生成与 CLI，`bullet_preview.py` 负责预览合成，`bullet_verify.py` 负责规格及自检，原命令不变。
- `tools/asset_sources.py` 共用于背景/弹幕下载：缓存与来源及内容标识绑定；`FORCE=1` 重取锁定来源，不等于更新来源；`--refresh` 才发布新的清单、字节及证据，失败恢复旧产物。

## 4. 处理要点（为什么看起来像实物）

核心思路：**用真实照片当材质，用物理直觉塑形**，不堆程序化渐变。

- **球类（dot / medium / large / option / bomb）**：球透镜折射 —— 把 NASA 星云照片
  以旋转/微畸变的平铺映射投进球体（真实玻璃球里是背景的一幅倒像，有亮脊、暗尘带，
  不是同心花纹）；再叠玻璃壳三件套：内侧暗环 + 菲涅尔亮边（右下新月形全反射，光从
  左上来）、柔和光箱反射 + 锐利太阳高光 + 轻微镜头泛光、底部透射焦散；内部微气泡与
  星点取自真实照片。最后做 filmic 肩部压缩并按弹种归一到目标明度。
- **rice（抛光金属米粒）**：纺锤轮廓（两端收尖）；真实金箔纵向箔纹 + USGS 金块微距
  碎晶做沿长轴的各向异性拉丝/碎晶高光；单侧宽反射亮瓣覆盖中轴 + 一条锐利细长白热镜面芯
  （hi 层）+ 亮 Fresnel 刃口 + 暗金侧腹 + 两端反光。**无中缝暗线/两瓣结构**；环境反射复用现有 CC0 散景素材。
- **talisman**：Met《Splashed-Ink Landscape》纸本空白区做和纸基底（纤维/霉斑/皱褶 +
  程序化折痕），墨书取自月山道宗行草的真实毛笔笔画（提取墨迹浓度、干笔飞白），
  朱印取自伴信友藏书印的真实印泥纹理；纸边有手工裁切抖动与边缘透光。
- **laser / shot**：真实长曝光光带 + 烟花棒火花做颗粒纹理，白热芯 + 体积光衰减 +
  发射端耀斑 / 白热弹头；按 renderer 的纵向拉伸方式设计为丝状纹理，拉伸后不断层。
- **halo**：解析式径向衰减（中心峰值、边缘精确归零、无环形硬边）+ 低幅真实散景调制，
  alpha 加抖动抑制 8-bit 色带。

本地审查图 `contact-sheet.png` 按 renderer 同一条链路在
Canvas 语义下模拟（premultiplied 合成、emissive 底衬、lighter halo、screen hi），
深色底展示每类 3 色 tint × 实际显示尺寸(1x) + 4x 放大；
`rice` 行展示灰度材质本体（金属米粒的 tint 变体以真实运行截图为准，审查图不重复铺 3 色）。

## 5. 已知限制

- 球体内部（尤其 `bomb` 50px）在 emissive 底衬 + screen 叠加后仍偏"亮而柔"；更暗
  内壁、更白热核心、额外锐高光、bomb 环状能量弧可提升对比，但受合成链路底衬亮度限制，
  再暗会拉低整体明度。
- `laser`：「细白热芯 + ≤0.25 alpha 的雾状外沿」，纵向火花按 Y 拉丝；
  它的 body 平均明度按"光束核心白热"特例放宽到 0.5–0.95（校验里有说明）。
- `shot` 尾部剪影在 4x 下缘有等离子拉丝抖动，属有意为之。
- 未做 HDR/晕影等后处理；tint 只靠 body 明度承载，极端亮色（如纯白弹）可能偏白。
- 所有源图/证据不入库：在新机器上需先跑 `fetch-sources.sh`（需要网络）。
- `rice` 的暗腹和白热高光仍受统一 body 硬亮度区间及渲染端 emissive 底衬约束。
