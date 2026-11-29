#!/bin/bash
# frames → H.264 MP4 (plays on iPhone, Android, desktop) + a poster image
# usage: enc.sh <framesDir> <out.mp4> <poster.jpg>
set -e
ffmpeg -loglevel error -y -f concat -safe 0 -i "$1/list.txt" -vf "fps=30,scale=780:1688:flags=lanczos,format=yuv420p" \
  -c:v libx264 -preset slow -crf 26 -profile:v high -level 4.1 -movflags +faststart -an "$2"
ffmpeg -loglevel error -y -ss 2.5 -i "$2" -frames:v 1 -q:v 4 -vf scale=390:-1 "$3"
