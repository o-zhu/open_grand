#!/bin/sh
# Keep the 60 fps picture master. Encode its two delivery versions directly
# from the big frames with the 24-bit source mix, avoiding a second AAC pass.
set -eu
master=${1:-"outputs/Open Grand.mp4"}
dir=${2:-outputs/film}
mix=${3:-private/film/soundtrack.wav}
mkdir -p "$dir"
credit='Open Grand · Lune II. Debussy and J. S. Bach, opening excerpts with a held final chord. Adapted piano samples from The bitKlavier Grand, Princeton (2021), and room measurements from Detmold University of Music (2020), CC BY 4.0. Fugue score after Kyle Rother, UCT. Full credits and changes at https://github.com/o-zhu/open_grand/blob/main/docs/film.md#film-credits'
deliver() {
  name=$1
  audio=$2
  shift 2
  echo "Writing $name"
  ffmpeg -nostdin -loglevel error -y -i "$master" -i "$mix" -map 0:v:0 -map 1:a:0 \
    -map_metadata -1 -map_chapters -1 "$@" -c:a aac -b:a "$audio" -ar 48000 \
    -metadata title="Open Grand" -metadata artist="Open Grand" \
    -metadata comment="$credit" -movflags +faststart "$dir/Open Grand - $name.mp4"
}
if [ "${ASPECT:-wide}" = portrait ]; then
  deliver "Mobile" 256k -vf 'fps=30,scale=1080:1350:flags=lanczos,format=yuv420p' \
    -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
    -c:v libx264 -preset slow -crf 15 -maxrate 16M -bufsize 16M -threads 6 \
    -profile:v high -level 4.1 -g 60
  exit
fi
deliver 4K 320k -c:v copy
social() {
  name=$1
  fps=$2
  level=$3
  crf=$4
  max=$5
  audio=$6
  deliver "$name" "$audio" -vf "fps=$fps,scale=1920:1080:flags=lanczos,format=yuv420p" \
    -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
    -c:v libx264 -preset slow -crf "$crf" -maxrate "$max" -bufsize "$max" \
    -threads 6 -profile:v high -level "$level" -g "$((fps*2))"
}
social X 30 4.1 15 17M 256k
social Reddit 60 4.2 14 34M 320k
