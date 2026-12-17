#!/bin/sh
set -eu
umask 077
runtime=${0%/*}
server=$1
fail() {
  echo "Local inspection could not start. Use available browser checks." >&2
  exit 1
}

# Probe from the installed bundle. Never let the probe read a protocol byte.
probe() {
  "$1" "$runtime/probe.cjs" </dev/null >/dev/null 2>&1 &
  pid=$!
  ticks=0
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$ticks" -ge 30 ]; then
      kill -9 "$pid" 2>/dev/null || :
      break
    fi
    /bin/sleep 0.1
    ticks=$((ticks + 1))
  done
  status=0
  wait "$pid" 2>/dev/null || status=$?
  [ "$status" = 42 ]
}

project=$(pwd -P)
case "${HOME:-}" in /*) ;; *) fail ;; esac
cache="$HOME/Library/Caches/shop.aimee.inspection"
try_node() {
  case "$1" in /*) ;; *) return 0 ;; esac
  [ -f "$1/node" ] && [ -x "$1/node" ] || return 0
  case "$1" in */.volta/bin|*/shims) return 0 ;; esac
  candidate=$(/usr/bin/readlink -f "$1/node" 2>/dev/null) || return 0
  case "$candidate" in
    "$project/node"|"$cache"/*) return 0 ;;
    "$project"/*) if [ "$project" != "$HOME" ]; then return 0; fi ;;
  esac
  if probe "$candidate"; then exec "$candidate" "$server"; fi
}

# Split on colons only. Never evaluate shell configuration or globs
# supplied in PATH. Search concrete version-manager installations as well.
remaining=${PATH:-}:
while [ -n "$remaining" ]; do
  try_node "${remaining%%:*}"
  remaining=${remaining#*:}
done
for dir in /opt/homebrew/bin /usr/local/bin /opt/homebrew/opt/node@*/bin \
    /usr/local/opt/node@*/bin "$HOME"/.nvm/versions/node/v*/bin \
    "$HOME"/.volta/tools/image/node/*/bin "$HOME"/.asdf/installs/nodejs/*/bin \
    "$HOME"/.local/share/fnm/node-versions/v*/installation/bin \
    "$HOME"/Library/Application\ Support/fnm/node-versions/v*/installation/bin; do
  try_node "$dir"
done

arch=$(/usr/bin/uname -m)
if [ "$arch" = x86_64 ] && [ "$(/usr/sbin/sysctl -in sysctl.proc_translated 2>/dev/null || :)" = 1 ]; then
  arch=arm64
fi
case "$arch" in
  arm64)
    url='@darwin-arm64.url@'
    entry='@darwin-arm64.member@'
    size=@darwin-arm64.size@
    archive='@darwin-arm64.archive@'
    binary='@darwin-arm64.executable@' ;;
  x86_64)
    arch=x64
    url='@darwin-x64.url@'
    entry='@darwin-x64.member@'
    size=@darwin-x64.size@
    archive='@darwin-x64.archive@'
    binary='@darwin-x64.executable@' ;;
  *) fail ;;
esac
dir="$cache/@version@/darwin-$arch"
node="$dir/node"

acquire() (
  set -e
  /bin/mkdir -p "$dir"
  [ -O "$dir" ] && [ ! -L "$dir" ] || exit 1
  /bin/chmod 700 "$dir"
  # macOS 13 and 14 require a file and a command. Keep the lock file so
  # waiters share one inode, and release the lock before serving stdio.
  /usr/bin/lockf -k -t 40 "$dir/lock" /bin/sh -eu -s -- \
    "$dir" "$url" "$entry" "$size" "$archive" "$binary" <<'ACQUIRE'
dir=$1
node="$dir/node"
url=$2
entry=$3
size=$4
archive=$5
binary=$6

verified() {
  [ -f "$1" ] && [ ! -L "$1" ] || return 1
  digest=$(/usr/bin/shasum -a 256 <"$1") || return 1
  [ "${digest%% *}" = "$2" ]
}

if [ -x "$node" ] && verified "$node" "$binary"; then exit 0; fi
stage=$(/usr/bin/mktemp -d "$dir/stage.XXXXXXXX")
trap '/bin/rm -rf "$stage"' EXIT
trap 'exit 1' HUP INT TERM
# Disable curlrc, reject redirects and cap writes even for chunked data.
code=$(ulimit -f $(((size + 511) / 512)) && /usr/bin/curl -q --silent --fail \
  --proto '=https' --connect-timeout 8 --max-time 30 --max-filesize "$size" \
  --output "$stage/archive" --write-out '%{http_code}' "$url")
[ "$code" = 200 ]
verified "$stage/archive" "$archive"
/usr/bin/tar -xOf "$stage/archive" "$entry" >"$stage/node"
verified "$stage/node" "$binary"
/bin/chmod 700 "$stage/node"
[ ! -d "$node" ]
/bin/mv -f "$stage/node" "$node"
ACQUIRE
)

# Keep errexit active inside the acquisition subshell (no conditional call).
set +e
acquire </dev/null >/dev/null 2>&1
status=$?
set -e
[ "$status" = 0 ] || fail
exec "$node" "$server"
