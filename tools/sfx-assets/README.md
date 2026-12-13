# 界面 / 战斗音效（assets/sfx）

把菜单**确认 / 取消 / 选择 / 暂停**与高频战斗反馈**擦弹 / 自机发弹 A·B /
敌机发弹 A·B·C** 从 WebAudio 振荡器实时合成替换为**预渲染立体声 FLAC 样本**
（48 kHz / 2ch / 16-bit）：Python + numpy/scipy 合成/分析 → 内存 WAV →
内置纯 Python FLAC 编码器逐样本转码 → 字节级写出 `assets/sfx/*.flac`。
依赖仅用于生成期（音频/科学计算类），浏览器运行时仍只加载 FLAC、不引入任何
JS 依赖（立体声由 WebAudio 直接解码播放）。

```bash
python3 -m pip install -r tools/sfx-assets/requirements.txt
```

生成脚本自检失败即退出码 1。

生成入口 `build-sfx.py` 保留编排、自检与 CLI；`sfx_synthesis.py` 管理合成及母带处理，`sfx_codec.py` 管理 WAV/FLAC 编解码。快速离线回归用 `python -B tools/test_tooling.py -v` 的微型样本，不生成整套音效。

| 文件 | 语义 | 触发点 |
|------|------|--------|
| `confirm.flac` | 确认（ok） | 菜单确认、进入下一屏、开始游戏 |
| `cancel.flac` | 取消 | 返回 / Esc / X |
| `select.flac` | 选择 | 菜单焦点移动（键盘/触屏焦点），可连续触发 |
| `pause.flac` | 暂停 | 对局中打开暂停层（Esc / 触屏暂停键） |
| `graze.flac` | 擦弹 | 擦弹判定；调用方 45 ms 节流（弹幕墙不叠成噪声） |
| `shot-a.flac` / `shot-b.flac` | 自机发弹 A/B | 自机射击（15% 触发率）；A/B 每次轮换避免疲劳 |
| `enemy-a.flac` | 敌弹 A（点弹/米弹） | 敌弹生成时按弹种分档，110 ms 节流 |
| `enemy-b.flac` | 敌弹 B（中弹/符弹） | 同上 |
| `enemy-c.flac` | 敌弹 C（大弹/激光） | 同上 |

运行时契约见 [`js/audio.js`](../../js/audio.js)：`SFX_FILE_MAP` 把语义键映射到
10 个文件，`AudioEngine.ensure()` 启动时预解码；样本就绪后 `sfx()` 直接
`AudioBufferSourceNode` 播放。`sfx('shot')` 内部轮换 `shot-a/shot-b`；
`AudioEngine.enemyShot(type)` 按弹种映射 A/B/C 并在 110 ms 内只响一次；
其余战斗音效（bomb/hit/dead/…）仍走原有振荡器合成。运行时 SFX 总线增益
`sfxGain = 0.9`（约 +7 dB；压缩器与 master 兜峰值）。样本播放失败
只告警一次并保持静音，不阻塞输入。

## 1. 声学依据（设计规则从哪来）

下列规则用于确定音高走向、分音结构、时长、频段与电平；标注 **[established]** 的
有文献/标准依据，**[speculative]** 的是本项目的工程取舍（未经听感实验验证）。

- **音高走向 ↔ 效价**：上行音高偏正向，下行偏负向；降调句尾表达确定/收束
  **[established]** — [Atten Percept Psychophys 2021](https://doi.org/10.3758/s13414-020-02198-6)、
  [Pers Soc Psychol Bull 2024](https://doi.org/10.1177/01461672241262180)。
  → 确认用 C5→G5→C6 上行琶音；取消用 G4→D4 下行四度。
- **等响曲线**：ISO 226:2023 下 2–5 kHz 最敏感（≈3–4 kHz 阈值最低）
  **[established]** — [ISO 226:2023](https://online.standard.no/en/iso-226-2023-3)。
  → 选择音放在 3 kHz（+12% 的 6 kHz 八度），以小能量获得清晰度；确认/取消的
  高次分音也落在这一带。
- **粗糙度 / 临界带**：不协和来自分音间隔小于临界带（Plomp–Levelt）；ERB 在
  500 Hz≈47 Hz、2 kHz≈194 Hz **[established]** —
  [Plomp & Levelt 1965](https://pubs.aip.org/asa/jasa/article-abstract/38/4/548/615274/Tonal-Consonance-and-Critical-Bandwidth)、
  [Sethares 1993](https://doi.org/10.1121/1.408175)、
  [Glasberg & Moore 1990](https://doi.org/10.1016/0378-5955(90)90170-T)。
  → 确认用大三度/五度（4:5:6、3:2）谐波列；暂停用 3:2 空心五度（无三度 =
  悬置感），避免低音区小二度/三全音；不做 Sethares 曲线优化（收益不抵复杂度）。
- **听觉逼近（looming）与紧迫度**：增强度、升频谱重心会被高估为"靠近"；
  仅有频谱线索也能产生 looming **[established]** —
  [Neuhoff 1998](https://doi.org/10.1038/25862)、
  [PNAS 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5594652/)、
  [Edworthy 1995](https://doi.org/10.1080/00140139508925271)。
  → 确认音起音亮、谐波亮度随阶次更快衰减（频谱重心回落 = 完成/收束）；
  取消音整体偏暗、用下行音高与软木槌音色表达撤退；不用气流噪声（滤波
  下扫的"呼气"容易被玩家听成"排气"）。
- **起音 / 时长 / 掩蔽**：短起音更响；被掩蔽的尾音会拉长主观时长；UI 音效应在
  下一次输入前衰减 **[established，工程化外推]** —
  [JASA 2008](https://pmc.ncbi.nlm.nih.gov/articles/PMC2676627/)、
  [CCRMA 起音时长笔记](https://ccrma.stanford.edu/STANM/stanms/stanm4/stanm4.pdf)。
  → 全部 4–6 ms 升余弦起音并收尾到零；选择音 60 ms（连续移动不叠掩蔽）。
- **听觉图标 vs 耳标（auditory icon / earcon）**：写实事件声与抽象动机各有适用
  场景 **[established]** — [Gaver 1986](https://doi.org/10.1207/s15327051hci0202_3)、
  [Blattner et al. 1989](https://doi.org/10.1207/s15327051hci0401_1)；
  听觉反馈比视觉更早诱发反馈相关电位 **[established]** —
  [Biol Psychol 2020](https://doi.org/10.1016/j.biopsycho.2020.107907)。
  → 四个音效是"耳标"（结构化动机），但用写实起音/呼吸噪声承载触感。
- **产品动机（网络梗，非声学理论）**：暂停音使用「114514」主题
  1 1 4 5 1 4（do do fa sol do' fa），时长 **0.50 s**（约 73 ms/音）。
  音色取中音区（C4–C5）钢片琴/音乐盒：只用整数谐波列（1–7 次），去掉
  2.76×/5.4× 等金属非谐分音；叠一层高八度闪光与极软的 3 ms 带通音头，
  频谱重心约 0.7 kHz，清晰但不金属、不尖亮。为去掉合成器的机械感：音距
  做 61/67/73/82/84 ms 的渐慢 rubato，每音加 ±4 ms 时序、±0.12% 音高、
  力度与衰减抖动；每个分音随机初相并成对轻微失谐（0.10–0.18%，慢拍频）；
  再由 4 线 FDN 给 0.45 s 的小空间尾音。不使用持续低音/长尾，避免糊化动机。
  末音停在 fa（下属音）不落回主音，语义上对应"暂时中断、尚未结束"的
   悬置感。
- **响度与真峰值**：ITU-R BS.1770-5 / EBU R 128 定义 K 加权节目响度与真峰值
  **[established]** — [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770/en)、
  [EBU R 128](https://tech.ebu.ch/publications/r128)；短音（<400 ms）的
  integrated 值（400 ms 门限）不稳定，故四个音效统一改用 **K 加权短时 RMS +
  峰值上限** 做相对电平锚（0.5 s 的暂停音也沿用同一锚点，保持相对关系）。
  这是 **[speculative] 工程取舍**。
- **物理模态合成（struck-body modal synthesis）**：每个音由一组模态叠加，
  每个模态有自己的 f/f0、非谐性、独立 T60 与初相；在此之上加 **velocity 映射**
  （力度同时改变起音时间与高次模态比例）与 **pitch_relax**（振幅大时有效刚度
  略降、音高偏低，随振幅衰减回正，对应真实板/棒的非线性振动）。前向模型参照
  [Rigid-Body Sound Synthesis with Differentiable Modal Resonators, ICASSP 2023](https://arxiv.org/abs/2210.15306)
  的模态共振器（本项目只做确定性前向合成，不训练网络）。
- **FDN 空间渲染**：4 条互质延迟线 + 归一化 Hadamard 无损反馈 + 每线一阶低通
  （频率相关衰减），替代手工早期反射；结构依据 AES Europe 2023 对无损 FDN 的
  综述 [Feedback Delay Networks for Artificial Reverberation](https://aeseurope2023.sched.com/event/1Ko8q/feedback-delay-networks-for-artificial-reverberation)。
- **感知 / 标准校验（自检输出）**：scipy STFT 提取**频谱重心**（起音/尾段）、
  **频谱平坦度**（噪声性）、**起音时间**、Sethares/Plomp–Levelt **ERB 粗糙度**；
  真峰值用 scipy 多相重采样 4×（[ITU-R BS.1770-5 (11/2023)](https://www.itu.int/rec/R-REC-BS.1770/en)
  思路）估计并约束在 -1.2 dBTP 以下；响度用 K 加权短时 RMS（短于 400 ms 不套用
  integrated 门限）。
- **机械感 / 避免平滑**（自机弹、擦弹）：用 **sample-and-hold 阶梯包络**代替
  平滑指数衰减，**硬削波**代替软饱和，**位压缩 + 采样保持**做数码砂砾，
  **离散音高阶梯**代替滑音，尾音用**硬门限**代替平滑混响拖尾；起音压到
  0.3–0.6 ms，靠瞬态与非线性给力量感。
- **中/侧立体声化**：合成/塑形得到的中置信号 mid 直接进 L/R；侧信号由级联
  全通（去相关）+ 250 Hz 低切得到，按音效给不同 width。L+R=2×mid，单声道折叠
  不抵消（手机单扬声器/居中播放可用），同时左右声道在中高频与房间尾音上产生差异
  （宽而不糊）。FLAC 用双声道独立子帧编码。
- **感知目标反解（analysis-by-synthesis）**：为每个音效定义描述子目标区间
  （见 §2.1），用 `scipy.optimize`（Powell，带参数界）反解后处理塑形参数
  （2 kHz 分频 tilt、3.5 kHz presence、onset 瞬态强调）；目标未达或越界时生成
  失败。这样音色/基频不动，只由感知包络约束“调亮/调暗/加瞬态”，避免手调参数
  漂移；`--analyze` 可只打印描述子、不写文件。
- 不做：每音效 integrated-LUFS 门限归一、ReplayGain、24-bit/96 kHz、抖动、
  <150 Hz 基频（小扬声器放不出，只浪费峰值裕量）——收益低于复杂度；空间感只做
  轻量 FDN，不做整段房间模拟。

## 2. 四个音效的规格（生成后实测）

48 kHz / stereo / 16-bit PCM；真峰值 / K 加权短时 RMS / 频谱重心 / ERB 粗糙度
由脚本自检打印（描述子与响度按中置 mid 度量；L+R=2×mid，
mono 折叠即原信号）。立体声宽度：confirm 0.16、cancel 0.10、select 0.10、
pause 0.22（侧信号 = 级联全通去相关 + 250 Hz 低切，只扩散中高频）。

| 音效 | 时长 | 设计 | 真峰值 dBTP | K 短时 RMS | FLAC |
|------|------|------|-------------|------------|------|
| confirm | 0.360 s | C5→G5→C6 上行物理模态钟（每模态独立 T60 + velocity 映射），另加低八度体感层 + 174.6 Hz thump + 金属点击瞬态（无气流）；+1.2% 微分音高上滑 + FDN 小房间；立体声宽 0.16 | -4.2 | -19.5 | 29,145 B |
| cancel | 0.340 s | G4→D4 下行物理模态软木槌 + 2.5 ms 轻击触感（无气流噪声层），-1.2%~-1.8% 轻微下滑 + FDN 小房间；立体声宽 0.10 | -9.0 | -22.5 | 14,130 B |
| select | 0.060 s | 3 kHz + 12% 6 kHz，高斯包络（σ=11 ms），2 ms 起音；不加混响（避免连续触发糊化）；立体声宽 0.10 | -20.0 | -28.5 | 6,077 B |
| pause | 0.500 s | 网络梗「114514」主题动机 1 1 4 5 1 4（do do fa sol do' fa），中音区钢片琴/音乐盒（整数谐波列 1–7 次，无金属非谐分音 + 高八度闪光 + 极短金属音头，无气流）；物理模态 + velocity 映射 + 渐慢 rubato + 轻微失谐拍频 + 0.45 s FDN 小空间；40 ms 尾部收束；末音 fa 未解决；立体声宽 0.22 | -5.3 | -23.0 | 32,256 B |
| graze | 0.065 s | 8 ms 精确网格金属双击（1.7/2.4 kHz 非谐簇 + 235 Hz clunk + 5.6 kHz 尖响），阶梯衰减 + 硬门限；无混响/气流；宽 0.08 | -10.7 | -24.9 | 8,574 B |
| shot-a | 0.075 s | 3.6 kHz 非谐簇（1/1.83/2.93/4.2×）+ 5.2 kHz FM 下坠 + 4 ms 网格三连刻度（6.8/5.6/4.6 kHz）+ 10.5 kHz 尖响 + 185 Hz clunk；宽 0.06 | -10.2 | -24.4 | 10,658 B |
| shot-b | 0.080 s | 低亮变体：2.4 kHz 金属簇 + 3.4 kHz FM + 5 ms 网格三连刻度；与 A 交替；宽 0.10 | -9.6 | -24.8 | 11,361 B |
| enemy-a | 0.062 s | 3.3 kHz 金属 tink + 4.2 kHz FM + 2.6 kHz 拖尾环 + 8.2 kHz 尖响；宽 0.10 | -9.6 | -26.7 | 8,724 B |
| enemy-b | 0.080 s | 2.5/1.95/1.5 kHz 三级下行棘轮（5 ms 网格、6-bit 位压缩）+ 金属体 + clunk；宽 0.13 | -9.9 | -25.7 | 11,158 B |
| enemy-c | 0.130 s | 700 Hz 金属体 + 320 Hz thump + 2.0/3.0 kHz 硬击 + 1.8/1.4/1.05 kHz 三级下行刻度；宽 0.11 | -6.6 | -23.8 | 16,777 B |

### 2.1 感知目标与反解结果

生成时先渲染“干声”，再以 `scipy.optimize` 反解后处理参数，使描述子落入下表
区间（起音重心 cAtk、尾段重心 cLate、频谱平坦度 flatness、起音时间 attack、
ERB 粗糙度 rough）。任何一项越界即 generation 失败。

| 音效 | cAtk/Hz | cLate/Hz | flatness ≤ | attack/ms | rough ≤ | 实测（优化后） |
|------|---------|----------|------------|-----------|---------|----------------|
| confirm | 520–1150 | 650–1400 | 0.0015 | ≤6 | 1e-3 | cAtk 579、cLate 713、loss 0 |
| cancel | 380–540 | 260–380 | 0.0005 | — | 1e-3 | cAtk 423、cLate 298、loss 0 |
| select | 2800–3300 | — | 0.0005 | — | — | cAtk 3043、loss 0 |
| pause | 680–900 | 600–800 | 0.0002 | — | 1e-3 | cAtk 724、cLate 664、loss 0 |
| graze | 2400–3400 | 1400–2600 | 0.05 | — | 1.2e-3 | cAtk 3005、cLate 1907、loss 0 |
| shot-a | 4500–6000 | 3000–5000 | 0.08 | — | 2.0e-3 | cAtk 4987、cLate 3801、loss 0 |
| shot-b | 3200–4400 | 2000–3500 | 0.06 | — | 1.6e-3 | cAtk 3451、cLate 2566、loss 0 |
| enemy-a | 3200–4400 | 1800–3200 | 0.05 | — | 1.4e-3 | cAtk 3274、cLate 2685、loss 0 |
| enemy-b | 2300–3000 | 900–1800 | 0.04 | — | 1.2e-3 | cAtk 2750、cLate 1508、loss 0 |
| enemy-c | 1300–1900 | 400–900 | 0.02 | — | 8e-4 | cAtk 1317、cLate 715、loss 0 |

**无气流噪声**：所有瞬态/砂砾都由短模态点击或位压缩后的音调瞬态构成，
不包含 breath/air 噪声层。flatness 只统计相对峰值 -60 dB 以上的有效谱峰，
避免 16-bit 量化噪底让稀疏短音虚高。目标区间用于**回归门禁**，不追求把声音
“优化”到某个单一值。高频类的响度整体上调（graze -24.9、shot -24.4/-24.8、
enemy -26.7/-25.7/-23.8），靠 45/110 ms 节流与 A/B 轮换控制密度，而不是靠
压低音量。

**参考基准（仅测量）**：战斗六音的设计参考 TH20 原作 SE 的客观时频特征
（时长、起音/衰减、频谱重心与频段占比）；只把测量值写进脚本目标区间与注释，
**未使用任何采样/音频字节**，参考文件不随仓库分发、管线也不读取它们。

后处理塑形只改亮度/瞬态，不改基频与模态比例：2 kHz 分频 tilt、2.5–5.2 kHz
presence、onset 瞬态强调；参数界限制在保守范围，偏离中性值另有正则惩罚。

电平校准：仓库内 BGM 实测约 **-14.1 LUFS**；经 `musicGain × master`（-11.6 dB）
后在总线约 -25.7。界面音效目标压在其下：confirm 提到 **-19.5**（确认需要更“有力”，
cancel -22.5、select -28.5（连续触发不抢耳）、pause -23.0。

## 3. 生成与自检

```bash
python3 tools/sfx-assets/build-sfx.py                    # 重建全部 FLAC 样本
python3 tools/sfx-assets/build-sfx.py --only select,pause # 只重建子集
```

脚本做的事：

1. 按上表参数做**物理模态合成**（每模态独立 T60、非谐性、初相；velocity 与
   pitch_relax 见 §1），再按需加 FDN 空间（固定随机种子）；
2. 用 numpy/scipy 提取**感知描述子**，以 `scipy.optimize`（Powell）反解后处理
   塑形参数，直到落入 §2.1 目标区间（`--analyze` 可只打印描述子、不写文件）；
3. 30 Hz 一阶高通去直流、K 加权短时 RMS 归一，并按 BS.1770-5 真峰值（scipy 4×
   多相重采样，按声道取最大）约束到 -1.2 dBTP 以下，2/4 ms 边缘淡出；
4. **中/侧立体声化**（宽度见 §2），两侧分别用 4× 过采样真峰值校验；
   16-bit 量化后用标准库 `wave` 写成 2ch 内存 WAV（中间格式，不落盘）；
5. 用 `wave` 读回 WAV 字节流，L/R 两个独立子帧逐样本经内置 FLAC 编码器写出：
   `fLaC` + STREAMINFO（channels-1=1，含交错 PCM MD5） + FIXED 0–4 阶预测
   子帧 + Rice 编码 + 帧头 CRC-8 / 帧尾 CRC-16，块大小 4096（末帧可短）；
6. 自检：FLAC 解回交错样本逐样本比对、STREAMINFO MD5/声道数/帧数/帧大小校验、
   双声道真峰值/边缘归零/时长/体积上限检查，感知目标 loss > 0.5 即失败，
   全部通过才落盘。

对 FLAC 编码器的边界：只支持**单声道 16-bit 48 kHz 固定块**、FIXED 预测与
Rice 分区 0，不是通用编码器（不写 LPC、多声道、变块）。如需更多音效，沿用
`BUILDERS` 里的 DSP 与 `TARGET_LUFS` 表即可，不要手改 `assets/sfx/*.flac`。

## 4. 验证记录与已知边界

- 生成脚本自检（10 个文件）+ 抽检 `ffprobe`（codec=flac / 48000 Hz / **2ch** /
  16-bit）+ `ffmpeg -ac 2` 解码交错样本与生成 PCM 一致（MD5 相同）；感知描述子/
  真峰值/响度由脚本自检打印，感知目标 loss > 0.5 即生成失败（**感知回归门禁**）。
- 单声道兼容：L+R = 2×mid，折叠后等于原始中置信号（立体声化是后处理，
  不改合成/塑形/归一化链路）。
- 高频触发类运行时接线：擦弹沿用 `gameCombat` 的 45 ms 节流；自机弹由
  `audio.sfx('shot')` 内部轮换 A/B；敌机弹 `game.spawnBullet` → `audio.enemyShot(type)`
  按弹种分 A/B/C 并 110 ms 节流。音频纯装饰，不影响逻辑、随机流或录像。
- **未验证**：真实浏览器 `decodeAudioData` 播放与主观听感验收。
  Chrome / Firefox / Safari 均支持原生 FLAC 的 `decodeAudioData`；若实际浏览器发现
  不支持原生 FLAC 的浏览器需把脚本输出改为 WAV 并同步 `SFX_FILE_MAP` 后缀。
- `select` 是唯一允许高频重复触发的音效：60 ms、单帧、低电平；若实际运行仍嫌吵，
  优先降 `TARGET_LUFS['select']`，不要改菜单节流逻辑。
