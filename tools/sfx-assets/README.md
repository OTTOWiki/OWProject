# 界面音效一期（assets/sfx）

工程第一期把菜单的**确认 / 取消 / 选择 / 暂停**四个音效从 WebAudio 振荡器实时合成
替换为**预渲染 FLAC 样本**：纯 Python 标准库合成 PCM → 写成内存 WAV → 内置
WAV→FLAC 编码器逐样本转码 → 字节级写出 `assets/sfx/*.flac`。不引入任何依赖
（不需要 ffmpeg / libsndfile / numpy），生成脚本自检失败即退出码 1。

| 文件 | 语义 | 触发点 |
|------|------|--------|
| `confirm.flac` | 确认（ok） | 菜单确认、进入下一屏、开始游戏 |
| `cancel.flac` | 取消 | 返回 / Esc / X |
| `select.flac` | 选择 | 菜单焦点移动（键盘/触屏焦点），可连续触发 |
| `pause.flac` | 暂停 | 对局中打开暂停层（Esc / 触屏暂停键） |

运行时契约见 [`js/audio.js`](../../js/audio.js)：`SFX_FILE_MAP` 把语义键映射到
文件，`AudioEngine.ensure()` 在启动时预解码 4 个样本；样本就绪后 `sfx()` 直接
`AudioBufferSourceNode` 播放，其余战斗音效（shot/graze/bomb/…）仍走原有振荡器
合成。样本播放失败只告警一次并保持静音，不阻塞菜单输入。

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
- **产品动机（网络梗，非声学理论）**：暂停音按需求使用「114514」主题
  1 1 4 5 1 4（do do fa sol do' fa），时长 **0.50 s**（约 73 ms/音）。
  音色取中音区（C4–C5）钢片琴/音乐盒：只用整数谐波列（1–7 次），去掉
  2.76×/5.4× 等金属非谐分音；叠一层高八度闪光与极软的 3 ms 带通音头，
  频谱重心约 0.7 kHz，清晰但不金属、不尖亮。为去掉合成器的机械感：音距
  做 61/67/73/82/84 ms 的渐慢 rubato，每音加 ±4 ms 时序、±0.12% 音高、
  力度与衰减抖动；每个分音随机初相并成对轻微失谐（0.10–0.18%，慢拍频）；
  再由 4 线 FDN 给 0.45 s 的小空间尾音。不使用持续低音/长尾，避免糊化动机。
  末音停在 fa（下属音）不落回主音，语义上对应"暂时中断、尚未结束"的
  悬置感。设计初版用的 Shepard–Risset 永续下行簇已弃用。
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
- **感知 / 标准校验（自检输出）**：Sethares/Plomp–Levelt **ERB 粗糙度**校验
  模态组合的可协和性；Hann + 4096 点 FFT 的**短时频谱重心**校验亮度；**真峰值**
  按 [ITU-R BS.1770-5 (11/2023)](https://www.itu.int/rec/R-REC-BS.1770/en)
  的 4× 过采样思路估计并约束在 -1.2 dBTP 以下。响度仍用 K 加权短时 RMS
  （短于 400 ms 不套用 integrated 门限）。
- 不做：每音效 integrated-LUFS 门限归一、ReplayGain、24-bit/96 kHz、抖动、
  <150 Hz 基频（小扬声器放不出，只浪费峰值裕量）——这些对本期的收益低于
  复杂度；空间感只做轻量 FDN，不做整段房间模拟。

## 2. 四个音效的规格（生成后实测）

48 kHz / mono / 16-bit PCM；真峰值 / K 加权短时 RMS / 频谱重心 / ERB 粗糙度
由脚本自检打印。

| 音效 | 时长 | 设计 | 真峰值 dBTP | K 短时 RMS | FLAC |
|------|------|------|-------------|------------|------|
| confirm | 0.360 s | C5→G5→C6 上行物理模态钟（每模态独立 T60 + velocity 映射），亮度随分音阶次更快衰减，+1.2% 微分音高上滑，4 ms 高通瞬态 + FDN 小房间 | -7.3 | -21.5 | 11,906 B |
| cancel | 0.340 s | G4→D4 下行物理模态软木槌 + 2.5 ms 轻击触感（无气流噪声层），-1.2%~-1.8% 轻微下滑 + FDN 小房间 | -9.1 | -22.5 | 6,536 B |
| select | 0.060 s | 3 kHz + 12% 6 kHz，高斯包络（σ=11 ms），2 ms 起音；不加混响（避免连续触发糊化） | -23.4 | -28.5 | 2,663 B |
| pause | 0.500 s | 网络梗「114514」主题动机 1 1 4 5 1 4（do do fa sol do' fa），中音区钢片琴/音乐盒（整数谐波列 1–7 次，无金属非谐分音 + 高八度闪光 + 极软带通音头）；物理模态 + velocity 映射 + 渐慢 rubato + 轻微失谐拍频 + 0.45 s FDN 小空间；40 ms 尾部收束；末音 fa 未解决 | -6.1 | -23.0 | 17,831 B |

电平校准：仓库内 BGM 实测约 **-14.1 LUFS**；经 `musicGain × master`（-11.6 dB）
后在总线约 -25.7。界面音效目标压在其下 9–15 dB，因此 confirm/cancel ≈
-21.5/-22.5、select ≈ -28.5（连续触发不抢耳）、pause ≈ -23.0。

## 3. 生成与自检

```bash
python3 tools/sfx-assets/build-sfx.py                    # 重建全部 4 个 FLAC
python3 tools/sfx-assets/build-sfx.py --only select,pause # 只重建子集
```

脚本做的事：

1. 按上表参数做**物理模态合成**（每模态独立 T60、非谐性、初相；velocity 与
   pitch_relax 见 §1），再按需加 FDN 空间（固定随机种子，噪声用 `random.Random`）；
2. 30 Hz 一阶高通去直流、K 加权短时 RMS 归一，并按 BS.1770-5 真峰值（4× 过采样）
   约束到 -1.2 dBTP 以下，2/4 ms 边缘淡出；
3. 16-bit 量化后用标准库 `wave` 写成内存 WAV（中间格式，不落盘）；
4. 用 `wave` 读回 WAV 字节流，逐样本经内置 FLAC 编码器写出：
   `fLaC` + STREAMINFO（含 PCM MD5） + FIXED 0–4 阶预测子帧 + Rice 编码 +
   帧头 CRC-8 / 帧尾 CRC-16，块大小 4096（末帧可短）；
5. 自检：FLAC 解回样本逐样本比对、STREAMINFO MD5/帧数/帧大小校验、
   真峰值/边缘归零/时长/体积上限检查，并打印 ERB 粗糙度与频谱重心
   （设计校验；数值接近 0 表示模态组合高度协和/无粗糙感），全部通过才落盘。

对 FLAC 编码器的边界：只支持**单声道 16-bit 48 kHz 固定块**、FIXED 预测与
Rice 分区 0，不是通用编码器（不写 LPC、多声道、变块）。如需更多音效，沿用
`BUILDERS` 里的 DSP 与 `TARGET_LUFS` 表即可，不要手改 `assets/sfx/*.flac`。

## 4. 验证记录与已知边界

- 生成脚本自检 + `ffprobe`（codec=flac / 48000 Hz / mono / 16-bit）+ `ffmpeg`
  解码逐样本与生成 PCM 一致（MD5 相同）；真峰值/响度/粗糙度/重心由脚本自检
  打印，任一越界即退出码 1。
- **未做**：浏览器实机 `decodeAudioData` 播放与主观听感验收（本期禁止调用浏览器）。
  Chrome / Firefox / Safari 均支持原生 FLAC 的 `decodeAudioData`；若实机发现
  旧版 Safari 不支持，可把脚本输出改为 WAV 并同步 `SFX_FILE_MAP` 后缀。
- `select` 是唯一允许高频重复触发的音效：60 ms、单帧、低电平；若实机仍嫌吵，
  优先降 `TARGET_LUFS['select']`，不要改菜单节流逻辑。
