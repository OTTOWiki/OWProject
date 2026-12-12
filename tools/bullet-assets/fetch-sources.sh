#!/usr/bin/env bash
# 仅使用 sources.json 锁定的地址与文件名。FORCE=1 强制重取锁定版本。
# --refresh 重新解析来源、核验 PD/CC0，下载成功后更新清单与 SHA-256。
set -euo pipefail
cd "$(dirname "$0")/../.."
exec "${PYTHON:-python3}" tools/asset_sources.py bullet-assets "$@"
