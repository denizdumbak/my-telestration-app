#!/bin/sh
# Test videosu: çim rengi zemin, hareketli "oyuncular", 440 Hz ses. ffmpeg gerekir.
set -e
OUT="$(dirname "$0")/../tests/fixtures/pitch.mp4"
ffmpeg -y -loglevel error \
  -f lavfi -i "color=c=0x3f8a3f:s=640x360:r=30:d=4,drawbox=x=0:y=0:w=640:h=56:color=0x888888:t=fill,drawbox=x='100+40*t':y=200:w=12:h=30:color=0xeeeeee:t=fill,drawbox=x='350-25*t':y=190:w=12:h=30:color=0x6d1f35:t=fill,drawbox=x=250:y=150:w=12:h=30:color=0xf2f2f2:t=fill,drawgrid=w=80:h=360:t=2:c=white@0.4" \
  -f lavfi -i "sine=frequency=440:duration=4" -c:v libx264 -pix_fmt yuv420p -b:v 400k -c:a aac -shortest "$OUT"
