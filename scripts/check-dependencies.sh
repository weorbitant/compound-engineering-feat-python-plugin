#!/bin/bash
# SessionStart hook: verify the REQUIRED superpowers plugin is installed and recent enough.
# Silent (exit 0) when fine. Otherwise prints {"systemMessage": "..."} on stdout (shown to
# the user as a warning) and still exits 0. Optional tools are documented in the README.

MIN_SUPERPOWERS="7.1.0"
installed="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/installed_plugins.json"

# Highest version across all superpowers@* entries; empty when none.
sp_version=""
if [ -f "$installed" ]; then
  sp_version=$(python3 - "$installed" <<'PY' 2>/dev/null
import json, re, sys
try:
    plugins = json.load(open(sys.argv[1])).get("plugins", {})
except Exception:
    sys.exit(0)
best = None
for key, entries in plugins.items():
    if key.split("@")[0] != "superpowers" or not isinstance(entries, list):
        continue
    for e in entries:
        v = str(e.get("version", ""))
        m = re.match(r"^(\d+)\.(\d+)\.(\d+)", v)
        if m:
            t = tuple(int(x) for x in m.groups())
            if best is None or t > best[0]:
                best = (t, v)
if best:
    print(best[1])
PY
)
fi

problem=""
if [ -z "$sp_version" ]; then
  problem="[REQUIRED] superpowers is not installed. Install (7.1.0 is published in obra/superpowers-marketplace):
  /plugin marketplace add obra/superpowers-marketplace
  /plugin install superpowers@superpowers-marketplace"
elif [ "$(printf '%s\n%s\n' "$MIN_SUPERPOWERS" "$sp_version" | sort -V | head -n1)" != "$MIN_SUPERPOWERS" ]; then
  problem="[REQUIRED] superpowers $sp_version is older than $MIN_SUPERPOWERS. The official marketplace may still serve 7.0.x; switch to obra/superpowers-marketplace:
  /plugin uninstall superpowers@claude-plugins-official
  /plugin marketplace add obra/superpowers-marketplace
  /plugin install superpowers@superpowers-marketplace"
fi

[ -z "$problem" ] && exit 0

python3 -c 'import json,sys; print(json.dumps({"systemMessage": "[py-micro-superpowers] " + sys.argv[1]}))' "$problem"
exit 0
