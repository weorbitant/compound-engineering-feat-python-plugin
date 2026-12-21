#!/bin/bash
# SessionStart hook: verify the REQUIRED superpowers plugin is installed and recent enough.
# Silent (exit 0) when fine. Otherwise prints {"systemMessage": "..."} on stdout (shown to
# the user as a warning) and still exits 0. Optional tools are documented in the README.

MIN_SUPERPOWERS="7.1.0"
installed="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/installed_plugins.json"

# Everything below needs python3; without it, warn (plain printf, fixed JSON-safe text).
if ! command -v python3 >/dev/null 2>&1; then
  printf '{"systemMessage": "[py-micro-superpowers] [REQUIRED] python3 is not on PATH, so superpowers >= %s could not be verified. Install python3 and restart Claude Code."}\n' "$MIN_SUPERPOWERS"
  exit 0
fi

# One line "<status> <version>": status is ok | old | oldpre | none | unreadable (oldpre: the
# best version is a prerelease below the minimum). Missing version parts count as 0 (7.1 = 7.1.0). The highest version
# across every superpowers@* entry (any marketplace, any scope) is the one compared.
#
# Version suffixes. installed_plugins.json records builds as X.Y.Z-<git sha>
# (e.g. 7.1.0-522986dabe61); that is the X.Y.Z release itself. A suffix is a PRERELEASE only
# when it is letters, optionally followed by digits (rc1, beta.2, alpha, dev3) and is not a
# 7-40 character hex string (a sha). A prerelease sorts below its release: 7.1.0-rc1 < 7.1.0.
# Any other suffix (a sha, +build metadata, anything unrecognised) counts as the release.
status="none"
if [ -f "$installed" ]; then
  status=$(python3 - "$installed" "$MIN_SUPERPOWERS" <<'PY' 2>/dev/null || echo unreadable
import json, re, sys

def key(v):
    num = r"^(\d+)(?:\.(\d+))?(?:\.(\d+))?"
    m = re.match(num + r"(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$", v)
    if not m:
        m = re.match(num, v)
        if not m:
            return None
        return tuple(int(x or 0) for x in m.groups()[:3]) + (1, "", 0)
    base = tuple(int(x or 0) for x in m.groups()[:3])
    suffix = m.group(4) or ""
    pre = re.match(r"^([A-Za-z]+)[.-]?(\d*)$", suffix)
    if suffix and pre and not re.match(r"^[0-9a-fA-F]{7,40}$", suffix):
        return base + (0, pre.group(1).lower(), int(pre.group(2) or 0))
    return base + (1, "", 0)

try:
    data = json.load(open(sys.argv[1]))
    plugins = data.get("plugins", {})
    if not isinstance(plugins, dict):
        raise ValueError("plugins is not an object")
except Exception:
    print("unreadable")
    sys.exit(0)
best = None
for name, entries in plugins.items():
    if name.split("@")[0] != "superpowers" or not isinstance(entries, list):
        continue
    for e in entries:
        v = str(e.get("version", "")) if isinstance(e, dict) else ""
        k = key(v)
        if k and (best is None or k > best[0]):
            best = (k, v)
if best is None:
    print("none")
else:
    status = "ok" if best[0] >= key(sys.argv[2]) else ("old" if best[0][3] else "oldpre")
    print(status + " " + best[1])
PY
)
fi
sp_version="${status#* }"
status="${status%% *}"

problem=""
case "$status" in
  ok) exit 0 ;;
  unreadable)
    problem="[REQUIRED] could not read installed_plugins.json ($installed): the file is not valid JSON or has an unexpected format, so superpowers >= $MIN_SUPERPOWERS could not be verified. Restart Claude Code or reinstall superpowers:
  /plugin install superpowers@superpowers-marketplace" ;;
  oldpre)
    problem="[REQUIRED] superpowers $sp_version is a prerelease older than $MIN_SUPERPOWERS. Install the release from obra/superpowers-marketplace:
  /plugin marketplace add obra/superpowers-marketplace
  /plugin install superpowers@superpowers-marketplace" ;;
  old)
    problem="[REQUIRED] superpowers $sp_version is older than $MIN_SUPERPOWERS. The official marketplace may still serve 7.0.x; switch to obra/superpowers-marketplace:
  /plugin uninstall superpowers@claude-plugins-official
  /plugin marketplace add obra/superpowers-marketplace
  /plugin install superpowers@superpowers-marketplace" ;;
  *)
    problem="[REQUIRED] superpowers is not installed. Install ($MIN_SUPERPOWERS is published in obra/superpowers-marketplace):
  /plugin marketplace add obra/superpowers-marketplace
  /plugin install superpowers@superpowers-marketplace" ;;
esac

python3 -c 'import json,sys; print(json.dumps({"systemMessage": "[py-micro-superpowers] " + sys.argv[1]}))' "$problem"
exit 0
