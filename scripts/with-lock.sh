#!/bin/bash
# Serialises everything that touches platforms/ or the shared emulator: scripts/with-lock.sh <command...>
LOCK=/tmp/musicplayer-build.lock
until mkdir "$LOCK" 2>/dev/null; do
    sleep 3
done
trap 'rmdir "$LOCK"' EXIT
"$@"
