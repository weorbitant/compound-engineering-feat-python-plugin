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

# Malformed JSON: distinct "could not read" message, never "not installed"
run_case malformed '{"version":2,"plugins":{'
expect_msg_has malformed "could not read installed_plugins.json" "not valid JSON or has an unexpected format"
case "$(msg_of)" in *"not installed"*) fail "malformed: says 'not installed'" ;; esac

run_case notobject '{"version":2,"plugins":[]}'
expect_msg_has notobject "could not read installed_plugins.json" "unexpected format"

run_case toplist '[1,2]'
expect_msg_has toplist "could not read installed_plugins.json" "unexpected format"

# Two-part versions: missing parts are 0, never "not installed"
run_case twopart '{"version":2,"plugins":{"superpowers@superpowers-marketplace":[{"version":"7.1"}]}}'
expect_empty twopart

run_case twopart_old '{"version":2,"plugins":{"superpowers@superpowers-marketplace":[{"version":"7.0"}]}}'
expect_msg_has twopart_old "superpowers 7.0 is older than 7.1.0"

# Multi-scope: the highest version across scopes and marketplaces wins
run_case multiscope '{"version":2,"plugins":{"superpowers@claude-plugins-official":[{"scope":"user","version":"7.0.2"},{"scope":"project","projectPath":"/x","version":"7.1.0"}]}}'
expect_empty multiscope

run_case multiscope_old '{"version":2,"plugins":{"superpowers@claude-plugins-official":[{"scope":"user","version":"7.0.1"},{"scope":"local","projectPath":"/x","version":"7.0.2"}],"superpowers@other-mkt":[{"scope":"user","version":"6.9.0"}]}}'
expect_msg_has multiscope_old 7.0.2 7.1.0

# Prerelease sorts below its release; a build-sha suffix is the release itself
run_case prerelease '{"version":2,"plugins":{"superpowers@superpowers-marketplace":[{"version":"7.1.0-rc1"}]}}'
expect_msg_has prerelease 7.1.0-rc1 "prerelease older than 7.1.0"
case "$(msg_of)" in *"7.0.x"*) fail "prerelease: carries the 7.0.x marketplace hint" ;; esac

run_case prerelease_beta '{"version":2,"plugins":{"superpowers@superpowers-marketplace":[{"version":"7.1.0-beta.2"}]}}'
expect_msg_has prerelease_beta 7.1.0-beta.2 "prerelease older than 7.1.0"

run_case prerelease_next '{"version":2,"plugins":{"superpowers@superpowers-marketplace":[{"version":"7.2.0-rc1"}]}}'
expect_empty prerelease_next

run_case buildsha '{"version":2,"plugins":{"superpowers@anthropic-plugin-directory":[{"version":"7.1.0-522986dabe61"}]}}'
expect_empty buildsha

run_case buildsha_letters '{"version":2,"plugins":{"superpowers@anthropic-plugin-directory":[{"version":"7.1.0-abcdef12"}]}}'
expect_empty buildsha_letters

run_case buildsha_old '{"version":2,"plugins":{"superpowers@anthropic-plugin-directory":[{"version":"7.0.2-522986dabe61"}]}}'
expect_msg_has buildsha_old 7.0.2-522986dabe61 "older than 7.1.0"

# No python3 on PATH: still a valid systemMessage, exit 0
nopy="$tmp_root/nopy-bin"; mkdir -p "$nopy"
out=$(env PATH="$nopy" CLAUDE_CONFIG_DIR="$tmp_root/ok" "$BASH" "$script" 2>/dev/null); rc=$?
[ "$rc" -eq 0 ] || fail "nopython: exit code $rc (want 0)"
expect_msg_has nopython "python3 is not on PATH" "7.1.0"

if [ "$fails" -ne 0 ]; then echo "check-dependencies tests: $fails failure(s)" >&2; exit 1; fi
echo "check-dependencies tests passed"
