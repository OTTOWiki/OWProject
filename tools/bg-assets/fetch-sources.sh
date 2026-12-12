#!/usr/bin/env bash
# =============================================================================
# OWProject — 关卡背景素材：公有领域/CC0 源图 + 许可证证据 下载记录（可复现）
#
# 用途：为 docs/level-background-redesign.md §4/§5 的 11 面绘卷 plate / 外围
#       backdrop / 8 个材质，取得 PD/CC0 日本绘画源图与博物馆 API 许可证证据。
#
# 输出（全部位于 .scratch/bg-assets/，不入库）：
#   sources/<key>-source.jpg    10 张源图原图（≈30MB；再跑不会重复下载）
#   licenses/<key>.json         10 份「博物馆 API 原始对象 JSON / Commons imageinfo JSON」
#                               —— 这就是许可证证据本体，勿改
#   evidence/search/*.json      发现阶段的 API 原始返回（Met v1.1 / CMA / Commons）
#   evidence/source-hashes.txt  下载后 sha256 + 字节 + 像素尺寸清单
#
# 授权规则（硬性）：只用 Public Domain / CC0，且以博物馆 API 对象记录或
#   Wikimedia Commons extmetadata 为证据；不接受聚合站 / Stock / 「免费商用」说辞。
#   6 张既有源（2026-11-15 由 asset-candidates 管线核过）在本轮复用；
#   4 张新增源（2026-11-22 搜索）覆盖：雨夜桥（b5）、花火游园（a6）、
#   神社/寺院聚落与鸟居（s1/a4）、地狱草纸火焰（patrol/b4）。
#
# 默认读锁定清单；FORCE=1 重新下载锁定版本；--refresh 重新解析并更新清单。
# 依赖 python3，刷新尺寸需 magick；SEARCH=1 另用 curl 留存搜索记录。
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
S=.scratch/bg-assets
if [[ ${SEARCH:-0} == 1 ]]; then
mkdir -p "$S/evidence/search"

UA='OWProject-bg-assets/1.0 (public-domain art research for a free fan game; repo maintainer contact)'
CURL=(curl -sS -L --fail --retry 3 --retry-delay 2 -m 180 -A "$UA")
api() { # api <url> <out> —— API JSON 总是重新取（很小，保证证据最新）
  "${CURL[@]}" "$1" -o "$2.tmp"
  mv "$2.tmp" "$2"
  echo "api   $2"
}

# ---------------------------------------------------------------------------
# 1. 发现阶段 API 调用（原始返回留档；最终采用哪张见 sources.json/README）
# ---------------------------------------------------------------------------
# Met v1.1 搜索（v1 已于 2026-10 下线）：hasImages=true，候选再逐对象拉取过滤 isPublicDomain
api "https://collectionapi.metmuseum.org/public/collection/v1.1/search?q=Ohashi%20Atake%20rain&hasImages=true" \
    "$S/evidence/search/met-ohashi-atake-rain.json"
api "https://collectionapi.metmuseum.org/public/collection/v1.1/search?q=fireworks%20Ryogoku&hasImages=true" \
    "$S/evidence/search/met-fireworks-ryogoku.json"
api "https://collectionapi.metmuseum.org/public/collection/v1.1/search?q=temple%20gate%20japan&hasImages=true" \
    "$S/evidence/search/met-temple-gate-japan.json"
# Cleveland 开放获取搜索（cc0=1 只返回 CC0 且带图的记录）
api "https://openaccess-api.clevelandart.org/api/artworks/?q=temple&cc0=1&has_img=true&limit=20" \
    "$S/evidence/search/cma-temple.json"
api "https://openaccess-api.clevelandart.org/api/artworks/?q=pagoda&cc0=1&has_img=true&limit=20" \
    "$S/evidence/search/cma-pagoda.json"
api "https://openaccess-api.clevelandart.org/api/artworks/?q=gate&cc0=1&has_img=true&limit=20" \
    "$S/evidence/search/cma-gate.json"
# Wikimedia Commons：namespace 6 = File；iiurlwidth=2000 取 2000px 缩略图 URL
api "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=Hell%20Scroll%20%E5%9C%B0%E7%8D%84%E8%8D%89%E7%B4%99&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiurlwidth=2000" \
    "$S/evidence/search/commons-hell-scroll.json"
api "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=Japanese%20temple%20gate%20painting&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url%7Csize%7Cextmetadata&iiurlwidth=2000" \
    "$S/evidence/search/commons-temple-gate-painting.json"
fi

"${PYTHON:-python3}" tools/asset_sources.py bg-assets "$@"

echo
echo "done. sources -> $S/sources/ ; licenses -> $S/licenses/ ; then run:"
echo "  bash tools/bg-assets/build-assets.sh"
