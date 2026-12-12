# 仓库外引用与原提交者环境（⚠️ 未入库；clone 后不存在）

> **状态：⚠️ 仅原提交者机器成立** — 本文随仓库提交与分发，但文中路径、工具、数据、证据只存在于**原提交者机器**且**未随仓库提交**；在任何 clone 中都不存在，不属于项目规格，也不得当作依赖、素材来源或复现前置。
> **用途**：集中登记其他文档无法避免的「仓库外引用」，并给出缺失时的降级——**防止 Agent/读者把不存在的路径当成仓库内容去读取、运行或依赖**。不在原机器上时一律按「不存在」处理：需要就按文中脚本重建，不需要就跳过。
> 本文件是仓库外引用的唯一登记处；其他文档必须提及时只写「见 `docs/local-environment.md`（⚠️ 未入库）」。通用环境规则（如 e2e 需要什么环境）不写在这里，这里只记录**具体某台原提交者机器**的事实。

## 1. GitHub 鉴权与 MCP

- 鉴权：原提交者机器环境变量 `OTTOWIKI_GITHUB_PAT`（未入库，clone 后不存在）。
- 原提交者机器的 GitHub MCP 配置（不属于项目前置；clone 后需自行配置或忽略）。
- 仓库 ruleset / required checks（`protect-main`）属 GitHub 项目外部设置，仓库内只有约定文本。

## 2. 截图评审：参考图与证据（⚠️ 未入库）

- 原作参考图：原提交者机器 `.worktrees/hud06/参考/参考截图/`（未入库，clone 后不存在；可能已清理）。若存在，从当前 worktree 用 `../hud06/参考/参考截图/` 定位；战斗优先 `th14 游戏界面.png`；暂停/主界面分别用 `th18暂停界面.png`、`th18主界面.png`。
- 最终截图与对比报告放 `.local-evidence/`（未入库，clone 后不存在，不属于运行时产物），用户看过后再清理；工作副本只放 `.worktrees/`（未入库）。
- 交付时提供启动方式（命令）与入口路由；预览地址仅当次验收用，不作为交付物。
- TH20 原始资源解包只保留在 `.local-evidence/th20-original/`（未入库，clone 后不存在），产品图用独立参数绘制，不复制原像素。
- 视觉验收中的原提交者设备（WebView）数字（见 [`archive/quality-audit-2026-11-28.md`](./archive/quality-audit-2026-11-28.md)）只代表该设备，clone 后不存在。

## 3. TH20 调研环境（⚠️ 原 `.scratch/README.md` 内容）

本目录的分析产物只用于复核；**所有方案的实现本身都不需要外部来源**。

### 3.1 依赖矩阵

| 文档 / 后续工作 | 实现是否需要 `~/Touhou20` | thtk | `th20.dat` | 说明 |
|---|---|---|---|---|
| [th20-reference-report.md](./archive/th20-reference-report.md)（总报告） | 否 | 否 | 否 | 报告已完成；证据已固化在文档行号里 |
| [th20-handling-plan.md](./archive/th20-handling-plan.md)（手感） | 否 | 否 | 否 | 重新核对 TH20 判定/擦弹行号时才需 `~/Touhou20` |
| [items-score-progress-plan.md](./archive/items-score-progress-plan.md) | 否 | 否 | 否 | 改动全在本仓；TH20 侧只作文档引用 |
| [background-rebuild-plan.md](./archive/background-rebuild-plan.md)（背景） | 否 | 否 | 否 | STD 脚本在 `~/Touhou20/scripts/recovered/std/`（静态文本） |
| [loading-petals-plan.md](./archive/loading-petals-plan.md)（落花） | 否 | 否 | 否 | 已用 FreeGameSprites CC0 素材；再核对原作贴图才需 dat+thanm |
| [stage-content-plan.md](./archive/stage-content-plan.md)（关卡） | 否 | 否 | 否 | runner 与原型表全在本仓写 |
| [stage-difficulty-model.md](./archive/stage-difficulty-model.md)（难度模型） | 需（仅复核） | 否 | 否 | 数字已固化在 `th20-ecl-shots.json`；重算才需 ECL 文本 |
| [content-volume-outlook.md](./archive/content-volume-outlook.md) | 否 | 否 | 否 | 内容量数字全部来自已入库的提取结果 |

唯一"实现时会用到"的外部物是 `.scratch/th20-extract/tex/ascii/loading@ascii@7.png`——它已明确排除、不应用于产品（原作素材），只作逆向参考。

### 3.2 已入库分析产物

| 文件 | 用途 |
|---|---|
| `docs/archive/evidence/th20-feel-factsheet.md` / `th20-std-factsheet.md` / `stages-factsheet.md` / `loading-petals-factsheet.md`（⚠️ 原 `.scratch/`，已归档） | 各文档的事实卡（带 `文件:行号` 证据） |
| `.scratch/face-capture.mjs` / `face-difficulty.mjs` | 本作无头章节捕获与率量/反应窗计算（只用本仓） |
| `.scratch/v3.py` | 唯一的 TH20 ECL 开火提取器（自带自检；需 `~/Touhou20`） |
| `.scratch/th20-bullet-radii.json` / `th20-ecl-shots.json` / `thanm.c` / `reg.h` / `anmmap.c` | 已提取数据与 thtk 源码快照 |

### 3.3 外部来源与获取（⚠️）

- **`~/Touhou20`**：TH20 源码重建工程（`https://github.com/Oracatt/Touhou20`，见其 README）。原提交者机器路径 `~/Touhou20`（未入库，clone 后不存在），不在本仓库内，也不应放进仓库。全程**只读**；每次调研后应能验证 `cd ~/Touhou20 && git status --porcelain` 为空。缺失时 `v3.py` 无法重跑，但已入库的提取数据仍可引用。
- **thtk**（`https://github.com/thpatch/thtk`，固定 commit `892114a0fcaa0bbdaaecf3cb4ad56f758683fb40`）：原提交者机器的 Termux 里 `thdat` / `thanm` / `thstd` 在 `$PREFIX/bin`（clone 后不存在，需自行安装）。只用到列归档、解单个成员、导出纹理。thtk 不内置指令名，语义必须从 `~/Touhou20` 的 `anm_vm.cpp` 读。
- **`th20.dat`**：原版《東方錦上京》游戏目录内，用户自行提供；原提交者机器路径示例（仅示意，clone 后不存在）`/data/user/0/com.termux/files/home/th20.dat`，期望 SHA-256 `9db8d7c43fbacec95614163d4c3e1d254e82169f8550177ee849831130590494`。`plNN.sht`（自机速度）不在 dat 内，任何来源都拿不到。

重跑说明：

```bash
# 本作：无头捕获（默认 7200 帧/章；输出约 98MB，已被 .gitignore 排除）
node .scratch/face-capture.mjs > .scratch/face-capture-7200.json
node .scratch/face-difficulty.mjs

# TH20：ECL 开火提取（自检必须通过：自检 n601 == raw601）
python3 .scratch/v3.py
python3 .scratch/v3.py --ecl ~/Touhou20/scripts/recovered/ecl --out .scratch/th20-ecl-shots.json
# 输入缺失、为空或自检不通过时非零退出，保留已有输出；成功才原子替换。

# 重新提取原作加载素材（仅逆向参考，不得进 assets/）
mkdir -p .scratch/th20-extract && cd .scratch/th20-extract
thdat -x 20 /path/to/th20.dat ascii.anm
mkdir -p tex && cd tex && thanm -uux20 ../ascii.anm
```

### 3.4 场景过渡遮罩采样核对（⚠️ 原提交者机器 TH20 逆向）

- 通过原提交者机器的 TH20 原始 `screenswitch.anm` 与纹理解包核对采样：128×128 sprite 读取 64×64 tile 的 `(0,1)..(128,129)`，横向重复两次，前63/128高度扫描纹理、后65/128高度延展真实底行；首次转场将 U wrap／V clamp 烘焙并缓存为单张128×128 Alpha sprite，统一周期端点透明度。
- 产品图 `assets/ui/scene-wipe-mask.avif` 用独立参数绘制，不复制原像素；原资源只保留在 `.local-evidence/th20-original/`（未入库，clone 后不存在）。

### 3.5 失败与降级

| 缺失 | 影响 | 降级 |
|---|---|---|
| `~/Touhou20` | `v3.py` 无法重跑 | 已入库的 `th20-ecl-shots.json` 仍可引用；文档行号仍可读 |
| 98MB 捕获未重跑 | `face-difficulty.mjs` 无法算 | 文档数字已固化；重跑捕获即可 |
| thtk / `th20.dat` | 无法再解原作素材 | 落花方案已走 CC0 路径，不需要 thtk |
| `plNN.sht` | 拿不到 TH20 自机速度 | 已在文档标为"不可比" |

### 3.6 引用纪律

1. 只在 `v3.py` 自检通过时引用其输出。
2. 本作"弹/秒"是沙盒峰值，不是实际游玩密度；"每面总弹数"不是内容属性。
3. TH20 的静态计数不等于单次游玩（含全部难度与子程序求和）。
4. thtk 给的是参数形状，不是语义；语义必须来自 `~/Touhou20` 的实现。
5. `th20.dat` 与原作素材不得进入 `assets/`，也不得用于产品（见 [`../assets/NOTICE.md`](../assets/NOTICE.md)）。

## 4. 弹幕写实贴图素材与处理（⚠️ 未入库）

- 权威清单与可重跑脚本在仓库内：[`tools/bullet-assets/`](../tools/bullet-assets/)（`fetch-sources.sh` 下载 + 许可证证据、`build-bullets.py` 处理、`sources.json` 机器可读清单、`README.md` 用法）。
- 源图、许可证 API 证据、处理中间件生成到 `.scratch/bullet-assets/`（`sources/`、`licenses/`、`work/`；未入库，clone 后不存在，运行 `fetch-sources.sh` 重建）；产品图输出在 `assets/bullets/`。
- 依赖网络与 NASA images API / Wikimedia Commons / Openverse（CC0/PDM）；缺失时脚本无法重跑，但已入库的 AVIF 资产可正常使用。
- 授权摘要写进 `assets/NOTICE.md`；逐文件来源/作者/许可证原文以原提交者机器的证据 JSON 为准（未入库，clone 后不存在）。

## 5. 原提交者机器的运行环境差异（⚠️ 未入库）

以下只记录原提交者机器的事实，clone 后不成立，**不要写进通用文档、也不得作为验收下限**：

- **e2e / Playwright**：原提交者机器为 Android/Termux，`npx playwright test` 报 `Unsupported platform: android`；原提交者机器以 `npm test` 为验证下限，完整 E2E 以 CI 为准。
- **无头 3D 截图/对比脚手架**：原提交者机器 `.scratch/bg3d-tex/harness/`（`bg3d-mode.html`）+ `.scratch/android-shim.mjs`（SwiftShader 软件渲染）。未入库、clone 后不存在；缺失时按 `docs/ui-visual.md` 的 fallback 用当前运行自建 baseline，或跳过。
- **参考图 / baseline**：见 §2；均为原提交者机器本地文件，clone 后不存在，按 `docs/ui-visual.md` §1 的 fallback 处理。
