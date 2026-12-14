#!/usr/bin/env bash
node_bin="$(command -v node 2>/dev/null)"
if [ -z "$node_bin" ]; then
  for c in "$HOME"/.nvm/versions/node/*/bin/node /opt/homebrew/bin/node /usr/local/bin/node; do
    [ -x "$c" ] && node_bin="$c"
  done
fi
[ -z "$node_bin" ] && exit 0
exec "$node_bin" "$@"
