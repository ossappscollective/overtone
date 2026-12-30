#!/bin/bash
# Builds the debug apk. Run through scripts/with-lock.sh: scripts/with-lock.sh scripts/build-android.sh
cd "$(dirname "$0")/.." || exit 1
set -a; . ./.env.ci; set +a
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
ns build android --env.devlog 2>&1 | tail -15
