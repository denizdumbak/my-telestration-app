#!/bin/sh
# 30 sn'lik küçük test videosu (kodlama testleri için). Kullanım: scripts/make-fixture-30.sh
set -e
OUT="$(dirname "$0")/../tests/fixtures/pitch30.mp4"
ffmpeg -y -loglevel error \
  -f lavfi -i "color=c=0x3f8a3f:s=640x360:r=30:d=30,drawbox=x=0:y=0:w=640:h=56:color=0x888888:t=fill,drawbox=x='100+10*t':y=200:w=12:h=30:color=0xeeeeee:t=fill,drawbox=x='350-8*t':y=190:w=12:h=30:color=0x6d1f35:t=fill,drawgrid=w=80:h=360:t=2:c=white@0.4" \
  -f lavfi -i "sine=frequency=440:duration=30" -c:v libx264 -preset veryfast -pix_fmt yuv420p -b:v 150k -g 15 -c:a aac -b:a 32k -shortest "$OUT"
