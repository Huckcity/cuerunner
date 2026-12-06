#!/bin/sh
# Opens the redesign build in its own window, with its own settings folder so the installed
# CueRunner's recent files and preferences are left alone.
cd "$(dirname "$0")/.." || exit 1
[ -f out/main/index.js ] || npx electron-vite build || exit 1
exec npx electron out/main/index.js --user-data-dir="$HOME/.config/cuerunner-redesign" "$@"
