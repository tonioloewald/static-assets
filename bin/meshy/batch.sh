#!/bin/bash
# Run meshy-creature.ts on each sheet named on stdin (one filename per line), four at a time.
# Each creature logs to <outDir>/run.log; a summary line per creature goes to stdout.
G=~/Downloads/gemini-manga-creature-references
OUT=~/Downloads/meshy-creatures
HERE=$(cd "$(dirname "$0")" && pwd)
run_one() {
  f=$1; base=${f%.png}; slug=${base#*-}; dir=$OUT/$base
  mkdir -p "$dir"
  if bun "$HERE/meshy-creature.ts" "$G/$f" "$slug" "$dir" 10000 3000 > "$dir/run.log" 2>&1; then
    echo "ok   $base $(grep -c saved "$dir/run.log") files"
  else
    echo "FAIL $base: $(tail -1 "$dir/run.log")"
  fi
}
export -f run_one; export G OUT HERE
xargs -P 4 -I{} bash -c 'run_one "$@"' _ {}
echo "batch done"
