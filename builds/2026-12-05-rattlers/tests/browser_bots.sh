#!/usr/bin/env bash
# Plays every table in headless Edge through the real UI path (?bot hook) and prints the result panel.
# usage: bash tests/browser_bots.sh   (from the build folder)
D=$(pwd -W 2>/dev/null || pwd)
E="C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
for q in "1&bot=least" "2&bot=least" "3&bot=least" "4&bot=most" "4&bot=least" "5&bot=least" "6&bot=least" "2&bot=most"; do
  out=$("$E" --headless=old --disable-gpu --window-size=1280,720 --virtual-time-budget=90000 --enable-logging=stderr --v=0 \
    --dump-dom "file:///$D/index.html?demo=$q" 2>"${TMPDIR:-.}/bb_err.txt")
  head=$(echo "$out" | grep -oE 'id="rHead"[^<]*>[^<]*' | sed 's/.*>//')
  txt=$(echo "$out" | grep -oE 'id="rText"[^<]*>[^<]*' | sed 's/.*>//')
  errs=$(grep -E "CONSOLE" "${TMPDIR:-.}/bb_err.txt" | grep -v chrome-extension | grep -ivE "AudioContext" | head -3)
  echo "demo=$q -> $head | $txt"
  [ -n "$errs" ] && echo "   console: $errs"
done
