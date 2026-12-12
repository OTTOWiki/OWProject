# 素材与授权说明（assets）

## 代码

项目代码（`js/`、`css/`、`test/`、`tools/`、`functions/` 等）以 **GPL-3.0-or-later** 授权，全文见仓库根目录 `LICENSE`。

本目录下的素材**不随代码 GPL 授权**，按以下说明分别处理。

## BGM（`assets/bgm/*.ogg`）

- 来源：**东方 Project 原作游戏音乐**（原作 BGM）。
- 著作权归 **上海爱丽丝幻乐团（上海アリス幻樂団 / Team Shanghai Alice）** 及原作曲者。
- 本项目将其作为**东方 Project 二次创作游戏**使用；本说明仅为如实标注来源，**不代表已获得上海爱丽丝幻乐团对原作音乐素材的单独授权**。

> 依据官方《東方Projectの二次創作ガイドライン》（2024-05-31 更新，https://touhou-project.news/guideline/ ）：
> 禁止事项中包含「スクリーンショット、プレイ動画以外のゲーム素材を使用、公開する行為」（使用 / 公开截图与游玩视频以外的游戏素材）。
> 原作 BGM 属于「截图、游玩视频以外的游戏素材」。若对外发布本游戏，**建议**将 BGM 替换为同人编曲、已获授权的音源，或就原作音乐使用方式单独联系上海爱丽丝幻乐团；不要将本目录内的原作音乐文件再用于其他项目。

## 界面音效（`assets/sfx/*.flac`）

- 来源：`tools/sfx-assets/build-sfx.py` 以 Python + numpy/scipy 程序化合成（物理模态/FM/阶梯/位压缩 + 内置 FLAC 编码），**不含任何第三方采样**，不是从东方原作提取的游戏素材。
- 战斗六音（擦弹/自机弹/敌弹）的设计**只测量**了 TH20 原作 SE 的客观时频/包络特征（时长、起音、频谱重心、频段占比），把数值写进合成目标；**未使用任何采样或音频字节**，参考文件不随仓库分发。
- 授权：这些音效为本项目原创程序产物，随代码以 **GPL-3.0-or-later** 授权（全文见仓库根目录 `LICENSE`）。
- `pause.flac` 的旋律引用网络梗「114514」主题动机（1 1 4 5 1 4 = do do fa sol do' fa），以程序化钢片琴/音乐盒音色演奏（整数谐波列，无金属非谐分音），不含第三方录音/采样。
- 生成可复现：`python3 tools/sfx-assets/build-sfx.py`；声学依据、规格与自检说明见 `tools/sfx-assets/README.md`。

## 立绘 / 背景 / 其余图像

- 来源：**AI 生成**、以及 **公有领域 / CC0 博物馆开放素材**（逐项见下；后者为原创作品的自由授权复制，不是东方原作素材）。
- 性质：东方 Project **同人创作素材**。
- 官方二次创作指南未对 AI 生成素材作特别禁止；仍须遵守一般条件：标明是东方 Project 二次创作、不损害原作形象、不冒充官方内容、不侵犯他人权利、不做指南禁止的其他行为。
- 立绘 / 背景不随代码 GPL 授权；如需复用请自行确认合规性。
- `bg/battle-print.avif`：2026-09-20 经 AI 图像服务（`gpt-image-2`）生成的战斗外围印刷底材，原图 1536×1024；不是从东方原作提取的游戏素材。运行时使用 AVIF 压缩版本。
- `ui/pause-vine.avif`：2026-09-20 经 CPA Images API、`gpt-image-2` 生成藤蔓，提取透明轮廓并着淡青色后压缩；用于暂停与确认菜单装饰。
- `bg/difficulty-cathedral.avif`：经 AI 图像服务（`gpt-image-2`）独立生成的暗哥特教堂彩窗底材，原图1536×1024，供难度选择页使用；不含原作提取素材。
- `ui/loading-bg.avif`：以项目内既有 AI 生成素材 `bg/difficulty-cathedral.avif` 为底，压暗、加暗角与颗粒后导出的 1440×900 开屏背景；不是从东方原作提取的游戏素材，不包含原作素材像素。
- `ui/loading.avif`：项目内既有的 128×128 暗色纹理，仅作加载界面黑带与氛围层的材质叠加；不是从东方原作提取的运行时素材。
- `ui/petals-scroll.avif`：落花纹理。由 [FreeGameSprites — Cherry Blossom Petals](https://freegamesprites.com/en/assets/cherry-blossom-petals)（页面标注 CC0 1.0 / [Creative Commons Zero](https://creativecommons.org/publicdomain/zero/1.0/)）的 256×256 透明水彩素材裁出三片独立花瓣，重排为 512×1024 无缝纵铺纹理；源图与处理脚本不进入运行时，不是从东方原作提取的素材。
- `ui/player-placeholder.svg`：以代码绘制的占位空白人形轮廓，不使用原作角色图像；此SVG随代码以GPL-3.0-or-later授权，选择页用CSS分别着淡青／淡紫。

- `bg/menu-washi.avif`：主菜单满幅纸墨底材。以 **《Chrysanthemums by a Stream》**（尾形光琳／乾山传，约 1715–30，克利夫兰艺术博物馆 1958.206.2，**CC0**，https://clevelandart.org/art/1958.206.2 ）为源，裁切取景后做暖金／和纸色阶映射、左侧和纸淡化与局部虚化（保证奶油色描边菜单文字可读）、纤维颗粒与暗角，导出 1600×1000 AVIF；不是从东方原作提取的素材。
- `bg/settings-ink.avif`：设置页暗色底材。以 **《God of Thunder (Raijin)》**（俵屋宗达工作室，17 世纪中，克利夫兰艺术博物馆 2004.86，**CC0**，https://clevelandart.org/art/2004.86 ）为源，做金→靛紫色彩矩阵、中心压暗、暗角与颗粒，导出 1600×1000 AVIF；与 `bg/difficulty-cathedral.avif` 同属暗色幻想底材族，不是从东方原作提取的素材。
- `ui/tendency-plate.avif`：版面内 A/B 倾向条的暗漆板底衬。以 **《Rough Waves》**（尾形光琳，约 1704–9，大都会艺术博物馆 44918，**Public Domain**，https://www.metmuseum.org/art/collection/search/44918 ）浪纹裁片为源，做深青绿双色调、叠加暗漆底与上下金线、四边羽化 alpha，导出 728×92 AVIF；源图与处理脚本不进入运行时，也不是从东方原作提取的素材。
- `ui/scene-wipe-mask.avif`：本项目原创程序绘制的 256×256 周期基础 alpha 遮罩，不复制或逐点描摹原作纹理；白色 RGB 与上缘渐变 alpha 仅用于控制场景过渡透明度，图像下部为 alpha 255 实心区，左右边界在周期接缝处连续。该素材不是可见过渡背景，过渡期间实际可见图像始终来自下一场景背景。AVIF 使用 `Color` 与 `Alpha` 两路；透明外部为 alpha 0，渐变边缘保留 0–255 中间 alpha。


### 关卡背景素材（绘卷 3D 舞台）

- `bg/scene/*.avif`（11 张，900×1200）：版面 3D 舞台的 Billboard 绘卷贴图；`bg/backdrop/*.avif`（11 张，1600×1000）：战斗外围舞台底材；`bg/mat/*.avif`（8 张）：3D 场景材质（gold/ink/washi/wave/mist/cloud/grass/plum）。
- 全部由下列**公有领域 / CC0** 博物馆开放获取藏品经裁切、取景、双色调/主色映射、压暗、暗角与颗粒处理；不是从东方原作提取的游戏素材，也不含 AI 生成图。
- 处理入口：`tools/bg-assets/fetch-sources.sh` 按已登记来源下载和核验，`--refresh` 才更新来源清单与内容标识；`build-assets.sh` 使用配方与源/产物指纹判断共享层缓存。源图与许可证证据不随仓库分发。
- 来源清单（`tools/bg-assets/sources.json` 为机器可读权威）：
  - **Chrysanthemums by a Stream** / Ogata Kōrin (Japanese, 1658–1716), with Kenzan (attr.) / c. 1715–30 or after / Cleveland Museum of Art 1958.206.2 / CC0 1.0 (Cleveland Museum of Art Open Access; API share_license_status = "CC0") / https://clevelandart.org/art/1958.206.2 / 用于 s3、a4、a5
  - **Moon and Autumn Grasses** / Tawaraya Sōtatsu / mid- to late 17th century / The Metropolitan Museum of Art 1975.268.60, .61 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/48923 / 用于 s1、mat/gold、mat/grass
  - **Splashed-Ink Landscape** / Bokushō Shūshō / early 16th century / The Metropolitan Museum of Art 2015.300.55 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/53228 / 用于 b6、mat/ink
  - **White Plum Blossoms and Moon** / Itō Jakuchū / 1755 / The Metropolitan Museum of Art 2015.300.213 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/53408 / 用于 a6、mat/plum
  - **God of Thunder (Raijin)** / Tawaraya Sōtatsu workshop / mid-17th century / Cleveland Museum of Art 2004.86 / CC0 1.0 (Cleveland Museum of Art Open Access; API share_license_status = "CC0") / https://clevelandart.org/art/2004.86 / 用于 s2、patrol、ex
  - **Rough Waves** / Ogata Kōrin / ca. 1704–9 / The Metropolitan Museum of Art 26.117 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/44918 / 用于 a5、b4、ex、mat/wave
  - **Sudden Shower over Shin-Ōhashi Bridge and Atake (Ōhashi Atake no yūdachi), from One Hundred Famous Views of Edo** / Utagawa Hiroshige / 1857 / The Metropolitan Museum of Art JP2522 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/55433 / 用于 b5
  - **Fireworks at Ryōgoku Bridge, from One Hundred Famous Views of Edo** / Utagawa Hiroshige / 1858 / The Metropolitan Museum of Art JP642 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/37093 / 用于 a6
  - **The Torii Gate of Gion Shrine** / Unknown (Japanese, early 17th century) / early 17th century / The Metropolitan Museum of Art 60.164 / Public Domain (The Metropolitan Museum of Art Open Access; API isPublicDomain = true) / https://www.metmuseum.org/art/collection/search/45095 / 用于 s1、s3、mat/cloud
  - **Hell Scroll, Fire-Shaped Hell (火象地獄)** / Takeda Nobuo / Kaneko Kazuzō / Nissha Printing (reproduction publication) / 12th century original; modern reproduction / Wikimedia Commons (PD/CC0 reproduction of a Japanese National Treasure scroll) / CC0 1.0 (Wikimedia Commons extmetadata LicenseShortName = "CC0", License = "cc0") / https://commons.wikimedia.org/wiki/File:Hell_Scroll_%E7%81%AB%E8%B1%A1%E5%9C%B0%E7%8D%84.jpg / 用于 patrol、b4
- 逐文件映射与处理参数见各 stage 的 `usedIn` 字段；scene 与 backdrop 为同一 master 的竖/横取景，boss 观感差异由运行时调色而非另存素材。
- 授权合规：以上均为博物馆明确标注的 CC0 / Public Domain（Met Open Access、CMA Open Access、Wikimedia Commons PD 复刻）；素材随仓库分发不等于 GPL 授权，复用时请自行核对原始来源与许可。

### 关卡 3D 材质贴图

- `bg/tex/*.avif`（36 张，512×512）：版面 3D 舞台 12 类材质的真实照片 PBR 贴图，每类含 `albedo`（sRGB 灰度）、`normal`（NormalGL，非颜色）、`rough`（灰度，非颜色）三张；运行时优先使用照片贴图，缺失或加载失败时回退到程序化材质。
- 全部来自 [ambientCG](https://ambientcg.com) 的 **CC0 1.0** 素材（授权依据：https://ambientcg.com/license ）；不是从东方原作提取的素材，也不含 AI 生成图。
- 处理：`albedo` 由真实照片转灰度后归一化到该 kind 的亮度区间；`normal` 取 ambientCG `NormalGL` 缩放至 512×512 并轻微降噪；`rough` 由真实 `Roughness` 灰度重映射到该 kind 的粗糙度区间；统一以 `avifenc -q <按通道> -s 6 -y 420 --ignore-icc` 编码。
- 预算：单文件 ≤80KB，36 文件合计 ≤2.5MiB。
- 来源清单（`tools/bg3d-textures/sources.json` 为机器可读权威）：
  - **Wood 051** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Wood051 / 用于 wood
  - **Painted Wood 007 C** / ambientCG / CC0 1.0 / https://ambientcg.com/a/PaintedWood007C / 用于 lacquer
  - **Rock 030** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Rock030 / 用于 stone
  - **Granite 002 A** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Granite002A / 用于 granite
  - **Metal 009** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Metal009 / 用于 metal
  - **Rust 009** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Rust009 / 用于 rust
  - **Foil 002** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Foil002 / 用于 gold
  - **Asphalt 031** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Asphalt031 / 用于 asphalt
  - **Paper 001** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Paper001 / 用于 paper
  - **Porcelain 001** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Porcelain001 / 用于 ceramic
  - **Surface Imperfections 014** / ambientCG / CC0 1.0 / https://ambientcg.com/a/SurfaceImperfections014 / 用于 glass
  - **Fabric 030** / ambientCG / CC0 1.0 / https://ambientcg.com/a/Fabric030 / 用于 fabric
- 处理可复现：`bash tools/bg3d-textures/fetch-sources.sh`（下载 CC0 源包与许可证证据）与 `bash tools/bg3d-textures/build-textures.sh`（ImageMagick/avifenc 全量命令）；源包与许可证证据不随仓库分发（生成到 `.scratch/`，未入库；clone 后不存在，运行上述脚本可重新生成）。

### 弹幕贴图（写实贴图管线）

- `bullets/*.avif`（20 张）：`dot` 96²、`rice` 128×256、`talisman` 160×288（+`talisman-seal`）、`medium` 128²、`large` 224²、`laser` 160×640、`shot` 128×288、`option` 96²、`bomb` 320²、`halo` 256²；每种含灰度 `body` + 灰度高光 `hi` 两层，运行时由 `js/draw/bulletArt.js` 按弹色合成（halo×弹色 → body×弹色 multiply → talisman 朱印不 tint → hi screen）。`talisman-seal.avif` 是唯一保留彩色的叠加层（朱印）。
- 全部由下列**公有领域 / CC0** 素材经 numpy+PIL 处理（球透镜折射映射、玻璃壳菲涅尔/焦散、纸纤维与毛笔笔画提取、长曝光光带与火花叠加、金箔/金块微距的金属拉丝与各向异性反射、AVIF 编码）；**不含**从东方原作提取的游戏素材，也不含 AI 生成图。
- `bullets/rice.avif` / `rice-hi.avif`：**抛光黄金/金属米粒**——真实金箔（Met《Rough Waves》）纵向箔纹拉丝 + USGS 金块微距碎晶亮面 + 散景灯光环境反射；锐利细长镜面高光由 hi 层承担，无中缝暗线。
- 处理入口：`tools/bullet-assets/fetch-sources.sh` 默认按锁定清单下载并核验，`--refresh` 同步发布新来源、内容标识、字节与证据；`build-bullets.py` 生成灰度层，`bullet_preview.py` 合成审查图，`bullet_verify.py` 校验，素材清单为 `tools/bullet-assets/sources.json`。源图和证据生成到 `.scratch/`（未入库，clone 后不存在）。
- 来源清单（`tools/bullet-assets/sources.json` 为机器可读权威）：
  - **James Webb Space Telescope NIRCam Image of the "Cosmic Cliffs" in Carina Nebula** / NASA, ESA, CSA, STScI / Public Domain（NASA Media Usage Guidelines; NASA 内容一般不受版权保护）/ https://images.nasa.gov/details/carina_nebula / 球体内部折射星云
  - **Orion Nebula in Infrared** / NASA/JPL-Caltech / Public Domain（NASA Media Usage Guidelines）/ https://images.nasa.gov/details/PIA25434 / 球体内部第二环境
  - **Omega Centauri** / NASA/JPL-Caltech/UCLA / Public Domain（NASA Media Usage Guidelines）/ https://images.nasa.gov/details/PIA13125 / 内部星点
  - **Splashed-Ink Landscape** / Bokushō Shūshō / 16 世纪初 / The Metropolitan Museum of Art 2015.300.55 / Public Domain（Met Open Access; API isPublicDomain = true）/ https://www.metmuseum.org/art/collection/search/53228 / 符纸纤维、霉斑与皱褶
  - **Tsunodaishi Myohoji（角大師護符）** / Wolfgang Michel / 2012 / Wikimedia Commons / Public Domain（extmetadata LicenseShortName = "Public domain"）/ https://commons.wikimedia.org/wiki/File:Tsunodaishi_Myohoji.png / 和纸实拍质感参考
  - **Chintaku Reifu（鎮宅霊符）** / 国書刊行会 編 / 1915 / Wikimedia Commons / Public Domain（extmetadata LicenseShortName = "Public domain"）/ https://commons.wikimedia.org/wiki/File:Chintaku_Reifu_(%E9%8E%AE%E5%AE%85%E9%9C%8A%E7%AC%A6).png / 符箓篆书结构参考
  - **Calligraphy in Semi-Cursive Style (xing-caoshu)** / Yueshan Daozong（月山道宗）/ Cleveland Museum of Art 2003.353 / CC0 1.0（Cleveland Museum of Art Open Access; API share_license_status = "CC0"）/ https://clevelandart.org/art/2003.353 / 符纸上的真实毛笔墨书
  - **Texture paper** / Paolo Neo（Public Domain Images）/ Wikimedia Commons / Public Domain（extmetadata LicenseShortName = "Public domain"）/ https://commons.wikimedia.org/wiki/File:Texture_paper.jpg / 纸纤维高频
  - **Christmas Lights Bokeh Effect (Unsplash)** / thr3eyes / Wikimedia Commons / CC0 1.0（extmetadata LicenseShortName = "CC0"）/ https://commons.wikimedia.org/wiki/File:Christmas_Lights_Bokeh_Effect_(Unsplash).jpg / halo 散景光斑、气泡高光
  - **Lights-dark-abstract-bokeh** / Pixel.la Free Stock Photos / Wikimedia Commons / CC0 1.0 / https://commons.wikimedia.org/wiki/File:Lights-dark-abstract-bokeh_(24326849395).jpg / halo 大气光斑
  - **Mumbai sparkler (Unsplash)** / Bhushan Sadani / Wikimedia Commons / CC0 1.0 / https://commons.wikimedia.org/wiki/File:Mumbai_sparkler_(Unsplash).jpg / laser/shot 火花颗粒
  - **Light Painting with Sparkler and Kids Schwinn (Unsplash)** / Cassie Boca / Wikimedia Commons / CC0 1.0 / https://commons.wikimedia.org/wiki/File:Light_Painting_with_Sparkler_and_Kids_Schwinn_(Unsplash).jpg / laser/shot 长曝光光带
  - **GoldNuggetUSGOV** / U.S. Geological Survey (USGS) / Wikimedia Commons / Public Domain（extmetadata LicenseShortName = "Public domain"）/ https://commons.wikimedia.org/wiki/File:GoldNuggetUSGOV.jpg / 「金米弹」黄金表面微距（结晶亮面/划痕）
  - **Rough Waves（金箔屏风）** / Ogata Kōrin（尾形光琳）/ ca. 1704–9 / The Metropolitan Museum of Art 26.117 / Public Domain（The Metropolitan Museum of Art Open Access; API isPublicDomain = true）/ https://www.metmuseum.org/art/collection/search/44918 / 「金米弹」金箔表面的纵向箔纹/拉丝微纹理
  - **Konofumiwokaritemimuhito（伴信友藏书印）** / 伴信友（1773–1846）/ Wikimedia Commons / Public Domain（extmetadata LicenseShortName = "Public domain"）/ https://commons.wikimedia.org/wiki/File:Konofumiwokaritemimuhito.png / 朱印印泥纹理
- 授权合规：以上均为公有领域或 CC0（Wikimedia Commons、Met Open Access、Cleveland 开放获取、NASA Media Usage Guidelines）；未使用 CC-BY / CC-BY-SA、stock 聚合站或来源不明素材。素材随仓库分发不等于 GPL 授权，复用时请自行核对原始来源与许可。

## 通用二次创作条件（本项目遵守）

- 明确标注本作是 **基于东方 Project 的二次创作 / fan work**。
- 浏览器游戏按官方指南仅以 **免费游玩（free-to-play）** 提供；本项目当前无广告、无内购。
- 因二次创作产生的纠纷由创作者自行负责，上海爱丽丝幻乐团不承担责任。
