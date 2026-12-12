#!/usr/bin/env bash
# =============================================================================
# OWProject — 3D 关卡材质贴图：生成 assets/bg/tex 的 36 张 512×512 AVIF（可复现）
#
# 输入：.scratch/tex-src/src/<assetId>/<assetId>_1K-JPG_{Color,NormalGL,Roughness}.jpg
#       （由 tools/bg3d-textures/fetch-sources.sh 下载并记录许可证；
#         kind → assetId / 处理范围 / 输出名以 tools/bg3d-textures/sources.json 为权威）
# 输出：assets/bg/tex/<kind>-albedo.avif   512×512 sRGB 灰度：真实照片灰度化 →
#                                           auto-level → 归一化到该 kind 的 [lo,hi]
#       assets/bg/tex/<kind>-normal.avif   512×512 NormalGL（非颜色）
#       assets/bg/tex/<kind>-rough.avif    512×512 灰度：Roughness 重映射到 [rlo,rhi]
#       复核联系表 .scratch/bg3d-tex/review/final-sheet-{1,2}.jpg（不入库）
# 编码：avifenc -q <按通道> -s 6 -y 420 --sharpyuv --ignore-icc；超 80KB 自动降 q
# 预算：单文件 ≤80KB，36 文件合计 ≤2.5MB；末尾机械校验，任一不满足即退出非 0
# 运行：bash tools/bg3d-textures/build-textures.sh
# 依赖：ImageMagick 7（magick）、avifenc、python3
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
S=.scratch/tex-src
MANIFEST=tools/bg3d-textures/sources.json
REVIEW=.scratch/bg3d-tex/review
WORK=$S/work
mkdir -p "$REVIEW" "$WORK"
rm -f "$WORK"/*.png 2>/dev/null || true

# ---------------------------------------------------------------------------
# 1. 读取权威清单（输出目录 / 尺寸 / 预算 / 编码参数 / 每 kind 范围）
# ---------------------------------------------------------------------------
eval "$(python3 - "$MANIFEST" <<'PY'
import json, shlex, sys
d = json.load(open(sys.argv[1]))
a, b = d["avif"], d["budget"]
vals = {
    "OUT_DIR": d["outputDir"], "SIZE": str(d["outputSize"]),
    "PER_FILE": str(b["perFileBytes"]), "TOTAL_BUDGET": str(b["totalBytes"]),
    "Q_ALBEDO": str(a["quality"]["albedo"]), "Q_NORMAL": str(a["quality"]["normal"]),
    "Q_ROUGH": str(a["quality"]["rough"]),
    "MIN_Q": str(a["minQuality"]), "Q_STEP": str(a["qualityStep"]),
    "SPEED": str(a["speed"]), "YUV": a["yuv"],
    "SHARPYUV": "1" if a["sharpyuv"] else "0", "IGNORE_ICC": "1" if a["ignoreIcc"] else "0",
}
for k, v in vals.items():
    print("%s=%s" % (k, shlex.quote(v)))
PY
)"

kinds() {
  python3 - "$MANIFEST" <<'PY'
import json, sys
d = json.load(open(sys.argv[1]))
for k in d["kinds"]:
    p = k["processing"]
    print("\t".join([k["kind"], k["assetId"],
                     k["maps"]["albedo"], k["maps"]["normal"], k["maps"]["rough"],
                     str(p["srgb"][0]), str(p["srgb"][1]),
                     str(p["roughBytes"][0]), str(p["roughBytes"][1])]))
PY
}

map_file() { # map_file <assetId> <suffix>
  find "$S/src/$1" -maxdepth 1 -type f -name "*_$2.jpg" | head -n1
}

num() { awk -v a="$1" -v b="$2" 'BEGIN{printf "%.8f", b-a}'; }
pct() { awk -v v="$1" 'BEGIN{printf "%.6f%%", v*100}'; }   # IM7 的 -evaluate add 只认百分比/量子值

mkdir -p "$OUT_DIR"

# --sharpyuv 只在构建带 libsharpyuv 的 avifenc 上可用；本机对 RGB 输入（normal）
# 会报 "Conversion to YUV failed"，因此首次失败后自动回退为无 sharpyuv 的 420。
ADD_SHARP=$SHARPYUV
WARNED_SHARP=0

encode() { # encode <in.png> <out.avif> <quality>
  local in=$1 out=$2 q=$3 sz flags
  while :; do
    flags=(-s "$SPEED" -y "$YUV")
    (( IGNORE_ICC == 1 )) && flags+=(--ignore-icc)
    (( ADD_SHARP == 1 )) && flags+=(--sharpyuv)
    if ! avifenc -q "$q" "${flags[@]}" "$in" "$out" > /dev/null 2>&1; then
      if (( ADD_SHARP == 1 )); then
        ADD_SHARP=0
        (( WARNED_SHARP == 0 )) && echo "WARN: 本机 avifenc 的 --sharpyuv 对 RGB→YUV420 不可用，回退为无 sharpyuv 的 420" >&2
        WARNED_SHARP=1
        continue
      fi
      echo "ERROR: avifenc 编码失败: $in" >&2
      return 1
    fi
    sz=$(stat -c%s "$out")
    (( sz <= PER_FILE )) && return 0
    if (( q <= MIN_Q )); then
      echo "ERROR: $out ${sz}B 超过单文件预算 ${PER_FILE}B（q 已降到 $q）" >&2
      return 1
    fi
    q=$((q > MIN_Q + Q_STEP ? q - Q_STEP : MIN_Q))
  done
}

# ---------------------------------------------------------------------------
# 2. 逐 kind 处理并编码三通道
# ---------------------------------------------------------------------------
echo "kind        assetId                     albedo   normal    rough    512²"
while IFS=$'\t' read -r kind aid map_a map_n map_r alo ahi rlo_b rhi_b; do
  color=$(map_file "$aid" "$map_a")
  normal=$(map_file "$aid" "$map_n")
  rough=$(map_file "$aid" "$map_r")
  for f in "$color" "$normal" "$rough"; do
    [[ -n $f && -s $f ]] || {
      echo "ERROR: 缺少 $aid 的源贴图（先运行 tools/bg3d-textures/fetch-sources.sh）" >&2
      exit 1; }
  done

  rlo=$(awk -v b="$rlo_b" 'BEGIN{printf "%.8f", b/255}')
  rhi=$(awk -v b="$rhi_b" 'BEGIN{printf "%.8f", b/255}')
  albedo_png=$WORK/${kind}-albedo.png
  normal_png=$WORK/${kind}-normal.png
  rough_png=$WORK/${kind}-rough.png

  # albedo：真实照片 → 灰度 → 512（先缩放再取色阶，避免降采样收缩动态范围）→ 归一化到 [lo,hi]
  magick "$color" -colorspace Gray -resize "${SIZE}x${SIZE}!" -auto-level \
    -evaluate multiply "$(num "$alo" "$ahi")" -evaluate add "$(pct "$alo")" \
    -depth 8 "$albedo_png"
  # normal：NormalGL，非颜色；缩到 512 后轻微降噪，不做色阶/颜色归一化
  magick "$normal" -resize "${SIZE}x${SIZE}!" -blur 0x0.3 \
    -depth 8 "$normal_png"
  # rough：真实 roughness → 灰度 → 512 → 自动色阶 → 重映射到 [rlo,rhi]
  magick "$rough" -colorspace Gray -resize "${SIZE}x${SIZE}!" -auto-level \
    -evaluate multiply "$(num "$rlo" "$rhi")" -evaluate add "$(pct "$rlo")" \
    -depth 8 "$rough_png"

  encode "$albedo_png" "$OUT_DIR/${kind}-albedo.avif" "$Q_ALBEDO"
  encode "$normal_png" "$OUT_DIR/${kind}-normal.avif" "$Q_NORMAL"
  encode "$rough_png"  "$OUT_DIR/${kind}-rough.avif"  "$Q_ROUGH"
  printf '%-11s %-27s %5sK   %5sK   %5sK\n' "$kind" "$aid" \
    "$(( $(stat -c%s "$OUT_DIR/${kind}-albedo.avif") / 1024 ))" \
    "$(( $(stat -c%s "$OUT_DIR/${kind}-normal.avif") / 1024 ))" \
    "$(( $(stat -c%s "$OUT_DIR/${kind}-rough.avif") / 1024 ))"
done < <(kinds)

# ---------------------------------------------------------------------------
# 3. 机械校验：36 张齐全、512×512 可解码、单文件与总量预算
# ---------------------------------------------------------------------------
fail=0
total=0
for kind in $(kinds | cut -f1); do
  for ch in albedo normal rough; do
    f="$OUT_DIR/${kind}-${ch}.avif"
    if [[ ! -s $f ]]; then echo "MISSING $f" >&2; fail=1; continue; fi
    dims=$(magick identify -format '%wx%h' "$f" 2>/dev/null || true)
    [[ $dims == "${SIZE}x${SIZE}" ]] || { echo "BAD DIM $f ($dims)" >&2; fail=1; }
    sz=$(stat -c%s "$f")
    (( sz <= PER_FILE )) || { echo "OVER BUDGET $f ($sz B)" >&2; fail=1; }
    total=$((total + sz))
  done
done
count=$(find "$OUT_DIR" -maxdepth 1 -type f -name '*.avif' | wc -l)
(( count == 36 )) || { echo "COUNT $count != 36" >&2; fail=1; }
(( total <= TOTAL_BUDGET )) || { echo "TOTAL $total > $TOTAL_BUDGET" >&2; fail=1; }
(( fail == 0 )) || { echo "校验失败" >&2; exit 1; }
printf '校验通过：36 张 512×512，合计 %d B（%.2f MiB），上限 %d B（%.2f MiB）\n' \
  "$total" "$(awk -v b="$total" 'BEGIN{print b/1048576}')" \
  "$TOTAL_BUDGET" "$(awk -v b="$TOTAL_BUDGET" 'BEGIN{print b/1048576}')"

# ---------------------------------------------------------------------------
# 4. 复核联系表（.scratch 不入库）：albedo 2×2 平铺看接缝 / normal / rough
# ---------------------------------------------------------------------------
i=0
sheet=()
for kind in $(kinds | cut -f1); do
  magick montage "$OUT_DIR/${kind}-albedo.avif" "$OUT_DIR/${kind}-albedo.avif" \
    "$OUT_DIR/${kind}-albedo.avif" "$OUT_DIR/${kind}-albedo.avif" \
    -tile 2x2 -geometry 180x180+0+0 "$WORK/${kind}-albedo-tile.png"
  magick "$OUT_DIR/${kind}-normal.avif" -resize 220x220 "$WORK/${kind}-normal-view.png"
  magick "$OUT_DIR/${kind}-rough.avif"  -resize 220x220 "$WORK/${kind}-rough-view.png"
  sheet+=("$WORK/${kind}-albedo-tile.png" "$WORK/${kind}-normal-view.png" "$WORK/${kind}-rough-view.png")
  i=$((i + 1))
  if (( i % 6 == 0 )); then
    n=$((i / 6))
    magick montage -label '%t' -tile 3x -geometry 220x220+2+2 -background '#181818' \
      -fill white -pointsize 13 "${sheet[@]}" "$REVIEW/final-sheet-${n}.jpg"
    echo "review $REVIEW/final-sheet-${n}.jpg"
    sheet=()
  fi
done
