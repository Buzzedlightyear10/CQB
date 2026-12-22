#!/bin/bash
# Encode Blender renders (staged from the Mac into uploads/cqb/out) into web films in cqb/films.
set -e
SRC=/mnt/user-data/uploads/cqb/out
DST=/home/claude/cqb/films
mkdir -p "$DST"
n=0
for f in "$SRC"/*.mp4; do
  b=$(basename "$f")
  case "$b" in *.part.mp4|test_*) continue;; esac
  if [ ! -f "$DST/$b" ] || [ "$f" -nt "$DST/$b" ]; then
    ffmpeg -hide_banner -loglevel error -y -i "$f" -c:v libx264 -preset veryfast -crf 22 -pix_fmt yuv420p \
      -vf "scale=1280:800:flags=lanczos" -movflags +faststart -an "$DST/$b"
    n=$((n+1))
  fi
done
echo "encoded $n, total $(ls "$DST"/*.mp4 | wc -l), size $(du -sh "$DST" | cut -f1)"
