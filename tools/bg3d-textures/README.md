# tools/bg3d-textures — 关卡 3D 舞台照片 PBR 贴图管线

为 `assets/bg/tex/` 生成 12 类材质的真实照片 PBR 贴图（albedo / normal / rough 各一张，512×512 AVIF）。全部源素材来自 [ambientCG](https://ambientcg.com)（CC0 1.0，授权页 <https://ambientcg.com/license>）；`sources.json` 是 kind → assetId、处理范围与输出命名的机器可读权威，`assets/NOTICE.md` 的「关卡 3D 材质贴图」小节记录来源与预算。

## 产物

- `assets/bg/tex/<kind>-albedo.avif`：真实照片灰度化 → auto-level → 归一化到该 kind 的 `[srgbLo,srgbHi]`；sRGB。
- `assets/bg/tex/<kind>-normal.avif`：ambientCG `NormalGL` 缩到 512×512、`-blur 0x0.3` 降噪；非颜色。
- `assets/bg/tex/<kind>-rough.avif`：ambientCG `Roughness` 灰度 → auto-level → 重映射到 `[roughLo,roughHi]/255`；非颜色。
- `kind`（12）：`wood lacquer stone granite metal rust gold asphalt paper ceramic glass fabric`。
- 预算：单文件 ≤80KB（81920B），36 文件合计 ≤2.5MiB；单文件超限时脚本自动按步长降 AVIF q 重编，最终校验不通过则退出非 0。

## 复跑

```bash
bash tools/bg3d-textures/fetch-sources.sh    # 下载 12 个 1K-JPG 源包 + CC0 证据（生成到 .scratch/tex-src；未入库，clone 后不存在）
bash tools/bg3d-textures/build-textures.sh   # 处理 + 编码 36 张 AVIF + 机械校验 + 联系表
```

- `FORCE=1 bash tools/bg3d-textures/fetch-sources.sh` 可强制重新下载；已存在的源包默认跳过，脚本可重复执行。
- 依赖：`curl`、`unzip`、`python3`、`sha256sum` / `magick`（ImageMagick 7）、`avifenc`。
- 中间件：`.scratch/tex-src/`（源包、解包图、许可证证据）与 `.scratch/bg3d-tex/review/`（复核联系表）均未入库（clone 后不存在，运行 `fetch-sources.sh` / `build-textures.sh` 重建）。
- 复核联系表 `final-sheet-1.jpg` / `final-sheet-2.jpg` 为每 kind 的 albedo 2×2 平铺 + normal + rough，用于目检平铺接缝与法线方向。
- 编码参数（`sources.json` 的 `avif` 段）：`-s 6 -y 420 --sharpyuv --ignore-icc`；q 默认 albedo 57 / normal 62 / rough 52，单文件超预算时按 `qualityStep` 递减至 `minQuality`。
