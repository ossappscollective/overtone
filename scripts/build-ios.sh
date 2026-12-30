#!/bin/bash
# Builds for the iOS simulator. Run through the lock: scripts/with-lock.sh scripts/build-ios.sh
cd "$(dirname "$0")/.." || exit 1
set -a; . ./.env.ci; set +a
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
ns build ios --emulator --env.devlog 2>&1 | grep -v "^\s*$" | tail -25
