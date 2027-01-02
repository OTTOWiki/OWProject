# TH20 STD 背景系统 · 只读参考快照

> 状态：调研参考（非运行时、非本作规格）；2026-12-13 从上游复制。
> 来源：`https://github.com/Oracatt/Touhou20` — TH20 ver 1.00c PE32/x86 的独立 C++ 源码重建工程。
> 许可：上游仓库根未声明许可证（其 README 只说明外部工具与参考代码的许可证在各目录）；本目录仅作调研参考，不参与构建、不随运行时分发。

## 内容

- `stage_background/`：STD 背景对象、脚本 VM、相机/雾插值、分层绘制、视锥裁剪、网格扭曲的源码只读副本。
- `std/`：10 个关卡 STD 文本（`ENTRY:` / `QUAD:` / `INSTANCE:` / `SCRIPT:` 时间轴）。
- `anm/`：上述 STD 引用的关卡 ANM 文本（贴图清单 + 动画脚本）。
- `ecl-rhythm-stats.json`：TH20 ECL 节奏静态统计（等待直方图、rank 变体、调制计数），由上游 Touhou20 仓库的 `scripts/recovered/ecl/`（未入本仓，clone 后不存在）与 `.scratch/th20-ecl-shots.json` 汇总。
- `gameplay/`：Boss 阶段血量/限时/超时推进（`enemy_opcode_state.cpp`、`enemy_damage.cpp`）与敌方运动指令（`enemy_opcode_movement.cpp`）。
- `player_entity/`：玩家射击与火力（`firing.cpp`、`power.cpp`）。
- `boss-fight-stats.json`：各关 Boss/道中 Boss 的阶段数、血量、限时、运动指令数统计（帧→秒按 60Hz）。
- `msg-stats.json`：TH20 87 个 MSG 脚本的 entry/文本行/日文字符/opcode 统计。
- `scoring/`：TH20 计分相关源码——`hud_system/scoring.cpp`（分数滚动/新高）、`damage_regions/score.cpp`（内部 /10 计分）、`item_system/rewards.cpp`（点道具/满火力转分/碎片 Extend）、`card_system/finish.cpp`（符卡奖励结算）、`small_score/frame.cpp`（浮字）。

原游戏资源（`th20.dat`、贴图、音频）不在本目录，也不能随本仓库分发。

## 读法

1. `stage_background/README.md`：模块覆盖范围与已知验证边界。
2. `stage_background/background.hpp`：`Header` / `Object` / `Primitive` / `Instance` / `Instruction` 数据模型。
3. `stage_background/vm.cpp`：时间轴推进、同帧连续执行与 5 组插值。
4. `stage_background/camera_motion.cpp`：12 种运镜预设的参数化运动。
5. `stage_background/draw.cpp`：12 图层、D3D 雾状态、屏幕过渡。
6. `std/st01.std.txt` 最小、`std/st04a.std.txt` 最大；`anm/st04wla.anm.txt` 展示单关手绘贴图与关键帧规模。

## 边界

- 这是另一个游戏（原版 640×480、D3D9 固定管线）的实现，只对照机制，不搬坐标与数值。
- 上游源码按二进制恢复，验证覆盖因模块而异；CPU 对照 JSON 保留在 `stage_background/` 内，完整报告在上游 `reports/`。
- 需要更新时从上游重新复制并同步本 README；不要在本目录修改副本。
- `stage_background/README.md` 与 `stage_background/object_draw_validation.md` 为上游原样副本，其中引用的构建路径、可执行文件、脚本（如 `build_sources.ps1`）及同级目录（`../sprite_renderer/`、`../screen_effect`）仅属于上游 `Oracatt/Touhou20` 环境，本仓 clone 后不存在。
