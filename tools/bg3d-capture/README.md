# 版面 3D 固定节拍采样

在仓库根目录安装开发依赖（`npm ci`、`npx playwright install chromium`），启动 `python -m http.server 8080 --bind 127.0.0.1`，另一个终端执行：

```sh
node tools/bg3d-capture/capture.mjs .local-evidence/baseline
node tools/bg3d-capture/capture.mjs .local-evidence/check s1_mid s1_boss
```

输出目录 `.local-evidence/*` 未入库（clone 后不存在，运行脚本生成）。第一个参数是输出目录，随后是可选 mode；省略 mode 则遍历全部登记项。每次写入同名 PNG 和本次运行的 `metrics.json`，不同构建使用不同目录。`BG_URL` 可指定另一游戏根地址（含末尾 `/`）。默认使用游戏的 Three 镜像；在隔离环境可用 `BG_THREE_DIR` 指向与 `threeLoader.js` 对应版本的 Three `build/` 目录，Playwright 以其中的 `three.module.js` 和 `three.core.js` 响应首个镜像请求，不验证外网可达性。

脚本用独立页面预载正式素材并实例化 `PlayfieldStage3D`，无 HUD、无转场，每个 mode 从零开始，以 1/60 秒步长推进，分别在导演进度 0、0.5、1 绘制完整后处理帧。截图为 450×600 PNG。每帧记录：

- `centerV`：中心 270×360 的 HSV V 均值（0–1）；`edgeV`：上下各 60 行合计的均值。`histogram` 为全屏 V 字节值 0–255 对应的像素计数。
- `saturated`：全屏 HSV S ≥ 0.7 的像素比例（纯黑计 0）。
- `calls`、`triangles`：Three `renderer.info` 单帧合计，含场景、阴影与后处理，不含预载与 PMREM 构建。按 mode 分别取三个采样点的最大值与同环境基线比较；不代表实际帧率或整个旅程最坏值。

采样结束后，工具隐藏场景几何，关闭暗角与颗粒，使用最后一个 mode 的合成参数渲染均匀灰场。若画面全黑、出现饱和白或全屏 V 极差超过 1/255，工具报错退出。该检查用于发现固定位置的压暗或提亮，不计入场景截图和绘制预算。

中心 V ≤ 0.14，高饱和占比 < 0.06，绘制调用与三角形采样峰值各不超过基线的 1.2 倍。构图、运动和弹幕可读性仍需对照[实拍规范](../../docs/level-backgrounds.md)人工复核。
