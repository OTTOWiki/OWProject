#!/usr/bin/env bash
# =============================================================================
# OWProject — 3D 关卡材质贴图：ambientCG CC0 源下载 + 许可证记录（可复现）
#
# 用途：为 assets/bg/tex/<kind>-{albedo,normal,rough}.avif 取得 12 类真实照片
#       PBR 素材（albedo/normal/roughness 三通道）。全部来自 ambientCG，
#       许可为 CC0 1.0（站点授权页：https://ambientcg.com/license）。
#
# 输出（全部位于 .scratch/tex-src/，.scratch 已 gitignore，不入库）：
#   zips/<assetId>_1K-JPG.zip        12 个 1K-JPG 源包
#   src/<assetId>/                   解包出的 Color / NormalGL / Roughness 等
#   licenses/ambientcg-license.html  站点 CC0 授权页证据（每次重新获取）
#   licenses/<assetId>-api.json      素材 API 元数据（assetId / 显示名 / 分类 / 下载路径）
#   licenses/<assetId>-page.html     素材页面（含 CC0 声明）
#   evidence/manifest-resolved.tsv   解析后 kind→assetId 对照
#   evidence/source-hashes.txt       zip 的 sha256 + 字节数
#
# 运行：bash tools/bg3d-textures/fetch-sources.sh
#       FORCE=1 bash tools/bg3d-textures/fetch-sources.sh   # 强制重新下载
# 依赖：curl、unzip、python3、sha256sum
# 下一步：bash tools/bg3d-textures/build-textures.sh
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
S=.scratch/tex-src
MANIFEST=tools/bg3d-textures/sources.json
mkdir -p "$S/zips" "$S/src" "$S/licenses" "$S/evidence"

UA='OWProject-bg3d-textures/1.0 (asset pipeline for a free Touhou fan game)'
CURL=(curl -sS -L --fail --retry 4 --retry-delay 2 --retry-all-errors -m 300 -A "$UA")
FORCE=${FORCE:-0}

# manifest 的权威来源是 sources.json，不在此重复 assetId / URL。
manifest() {
  python3 - "$MANIFEST" <<'PY'
import json, sys
doc = json.load(open(sys.argv[1]))
for k in doc["kinds"]:
    print("\t".join([
        k["kind"], k["assetId"], k["pageUrl"], k["downloadUrl"],
        k["maps"]["albedo"], k["maps"]["normal"], k["maps"]["rough"],
    ]))
PY
}

api() { # api <url> <out> —— 证据 JSON 总是重新获取（很小，保证与清单/站点一致）
  "${CURL[@]}" "$1" -o "$2.part"
  mv "$2.part" "$2"
  echo "api   $2"
}

get() { # get <url> <out> —— 已存在且非空则跳过（FORCE=1 强制重下）
  local url=$1 out=$2
  if [[ $FORCE != 1 && -s $out ]]; then echo "skip  $out"; return; fi
  "${CURL[@]}" "$url" -o "$out.part"
  mv "$out.part" "$out"
  echo "ok    $out"
}

require_map() { # require_map <assetId> <suffix>
  local aid=$1 suffix=$2 f
  f=$(find "$S/src/$aid" -maxdepth 1 -type f -name "*_${suffix}.jpg" | head -n1)
  [[ -n $f ]] || { echo "ERROR: $aid 源包缺少 ${suffix}.jpg" >&2; exit 1; }
}

# ---------------------------------------------------------------------------
# 1. 站点授权页：CC0 1.0 的唯一权威证据
# ---------------------------------------------------------------------------
get "https://ambientcg.com/license" "$S/licenses/ambientcg-license.html"
grep -qi "Creative Commons CC0 1.0 Universal License" "$S/licenses/ambientcg-license.html" || {
  echo "ERROR: 授权页未出现 'Creative Commons CC0 1.0 Universal License'" >&2; exit 1; }
echo "license ok  CC0 1.0  (https://ambientcg.com/license)"

# ---------------------------------------------------------------------------
# 2. 逐 kind：素材页面/API 证据 + 1K-JPG 源包 + 解包 + 必需贴图存在性
# ---------------------------------------------------------------------------
printf 'kind\tassetId\tdisplayName\tcategory\tlicense\tevidenceUrl\n' > "$S/evidence/manifest-resolved.tsv"
: > "$S/evidence/source-hashes.txt"

while IFS=$'\t' read -r kind aid page dl map_a map_n map_r; do
  api="https://ambientcg.com/api/v2/full_json?id=${aid}&include=downloadData"
  api "$api"  "$S/licenses/${aid}-api.json"
  get "$page" "$S/licenses/${aid}-page.html"
  grep -qi "CC0" "$S/licenses/${aid}-page.html" || {
    echo "ERROR: ${aid} 素材页面未出现 CC0 声明" >&2; exit 1; }

  python3 - "$S/licenses/${aid}-api.json" "$kind" "$aid" >> "$S/evidence/manifest-resolved.tsv" <<'PY'
import json, sys
path, kind, aid = sys.argv[1], sys.argv[2], sys.argv[3]
asset = (json.load(open(path)).get("foundAssets") or [None])[0]
if not asset or asset.get("assetId") != aid:
    raise SystemExit("ERROR: API 返回的 assetId 与 manifest 不符: %s" % aid)
paths = [d.get("downloadLink", "") for cat in (asset.get("downloadFolders") or {}).values()
         for ft in (cat.get("downloadFiletypeCategories") or {}).values()
         for d in (ft.get("downloads") or [])]
if not any("1K-JPG" in p for p in paths):
    raise SystemExit("ERROR: %s 没有 1K-JPG 下载项" % aid)
print("\t".join([kind, asset.get("assetId", ""), asset.get("displayName", ""),
                 asset.get("displayCategory") or "", "CC0 1.0",
                 "https://ambientcg.com/license"]))
PY

  zip="$S/zips/${aid}_1K-JPG.zip"
  get "$dl" "$zip"
  mkdir -p "$S/src/$aid"
  unzip -oq "$zip" -d "$S/src/$aid"
  require_map "$aid" "$map_a"
  require_map "$aid" "$map_n"
  require_map "$aid" "$map_r"
  printf '%s  %s  %s  %s\n' \
    "$(sha256sum "$zip" | cut -d' ' -f1)" "$(stat -c%s "$zip")" "$aid" \
    "$(basename "$dl")" >> "$S/evidence/source-hashes.txt"
  echo "src   $kind <- $aid ($map_a/$map_n/$map_r)"
done < <(manifest)

echo
echo "完成：$(manifest | wc -l) 个 CC0 源已就绪。"
echo "  manifest-resolved.tsv  $(wc -l < "$S/evidence/manifest-resolved.tsv") 行"
echo "  source-hashes.txt      $(wc -l < "$S/evidence/source-hashes.txt") 行"
echo "下一步：bash tools/bg3d-textures/build-textures.sh"
