#!/bin/bash
# Tests for scripts/check-dependencies.sh (SessionStart hook)
set -u
script="$(cd "$(dirname "$0")/.." && pwd)/check-dependencies.sh"
fails=0
tmp_root=$(mktemp -d)
trap 'rm -rf "$tmp_root"' EXIT

fail() { echo "FAIL: $*" >&2; fails=$((fails + 1)); }

# run_case <name> <installed_plugins.json content or "-" for no file> [extra mkdir]
run_case() {
  local name="$1" json="$2" extra="${3:-}"
  local dir="$tmp_root/$name"
  mkdir -p "$dir/plugins"
  [ "$json" = "-" ] || printf '%s' "$json" > "$dir/plugins/installed_plugins.json"
  [ -z "$extra" ] || mkdir -p "$dir/$extra"
  out=$(CLAUDE_CONFIG_DIR="$dir" bash "$script" 2>"$dir/stderr"); rc=$?
  [ "$rc" -eq 0 ] || fail "$name: exit code $rc (want 0)"
}

msg_of() { printf '%s' "$out" | python3 -c 'import json,sys; print(json.load(sys.stdin)["systemMessage"])' 2>/dev/null; }

expect_empty() { [ -z "$out" ] || fail "$1: expected empty stdout, got: $out"; }
expect_msg_has() {
  local name="$1"; shift
  local m; m=$(msg_of) || true
  [ -n "$m" ] || { fail "$name: stdout is not JSON with systemMessage: $out"; return; }
  for needle in "$@"; do
    case "$m" in *"$needle"*) ;; *) fail "$name: message lacks '$needle': $m" ;; esac
  done
}

run_case ok '{"version":2,"plugins":{"superpowers@claude-plugins-official":[{"version":"7.1.0"}]}}'
expect_empty ok

run_case outdated '{"version":2,"plugins":{"superpowers@claude-plugins-official":[{"version":"7.0.2"}]}}'
expect_msg_has outdated 7.0.2 7.1.0 obra/superpowers-marketplace

run_case missing '{"version":2,"plugins":{}}'
expect_msg_has missing superpowers "/plugin install superpowers@superpowers-marketplace"

run_case nofile -
expect_msg_has nofile superpowers "/plugin install superpowers@superpowers-marketplace"

run_case decoy '{"version":2,"plugins":{}}' plugins/cache/x/y/1.0.0/docs/superpowers
expect_msg_has decoy superpowers "/plugin install superpowers@superpowers-marketplace"

run_case othermkt '{"version":2,"plugins":{"superpowers@other-mkt":[{"version":"7.2.0"}]}}'
expect_empty othermkt

if [ "$fails" -ne 0 ]; then echo "check-dependencies tests: $fails failure(s)" >&2; exit 1; fi
echo "check-dependencies tests passed"
