#!/bin/sh
# 1080p performans test videosu (8 sn, 30 fps, H.264, ses var). Kullanım: scripts/make-fixture-1080.sh [çıktı.mp4]
set -e
OUT="${1:-/tmp/tac-pitch-1080p.mp4}"
ffmpeg -y -loglevel error \
  -f lavfi -i "testsrc2=s=1920x1080:r=30:d=8" \
  -f lavfi -i "sine=frequency=440:duration=8" -c:v libx264 -preset veryfast -pix_fmt yuv420p -b:v 8M -c:a aac -shortest "$OUT"
echo "$OUT"
