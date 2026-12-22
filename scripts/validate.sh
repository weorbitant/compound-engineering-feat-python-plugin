#!/usr/bin/env bash
# Structural validation for the plugin: frontmatter, links, stale refs, scripts.
# Run from the repo root: ./scripts/validate.sh
set -uo pipefail

cd "$(dirname "$0")/.."
fail=0
err() { echo "FAIL: $*" >&2; fail=1; }
warn() { echo "warn: $*" >&2; }

# 1. Skill frontmatter: name matches directory, description present
for dir in skills/*/; do
  skill="${dir%/}"
  base="$(basename "$skill")"
  md="$skill/SKILL.md"
  [ -f "$md" ] || { err "$skill has no SKILL.md"; continue; }
  name=$(grep -m1 '^name:' "$md" | sed 's/^name:[[:space:]]*//')
  [ "$name" = "$base" ] || err "$md: name '$name' != directory '$base'"
  grep -q '^description:.' "$md" || err "$md: missing description"
done

# 2. Agent frontmatter: name matches filename, description present
for f in agents/*/*.md; do
  base="$(basename "$f" .md)"
  name=$(grep -m1 '^name:' "$f" | sed 's/^name:[[:space:]]*//')
  [ "$name" = "$base" ] || err "$f: name '$name' != filename '$base'"
  grep -q '^description:.' "$f" || err "$f: missing description"
done

# 3. No bare backtick refs to bundled files in SKILL.md (must be markdown links)
if grep -lE '`(references|assets|scripts)/[^`]+`' skills/*/SKILL.md >/dev/null 2>&1; then
  grep -lE '`(references|assets|scripts)/[^`]+`' skills/*/SKILL.md | while read -r f; do
    err "$f: bare backtick reference — use a markdown link"
  done
  fail=1
fi

# 4. Markdown links to bundled files must resolve; bundled files should be linked
for dir in skills/*/; do
  md="${dir}SKILL.md"
  [ -f "$md" ] || continue
  # links -> disk
  while read -r target; do
    [ -n "$target" ] || continue
    [ -e "$dir$target" ] || err "$md: broken link to $target"
  done < <(grep -oE '\]\((\./)?(references|assets|scripts)/[^)]+\)' "$md" | sed -E 's/^\]\(//; s/\)$//; s/^\.\///')
  # disk -> links (warning only; some assets are loaded by scripts, not prose)
  for sub in references scripts assets; do
    [ -d "$dir$sub" ] || continue
    while read -r f; do
      rel="${f#"$dir"}"
      grep -qF "$rel" "$md" || warn "$f not linked from $md"
    done < <(find "$dir$sub" -type f ! -name "*.pyc")
  done
done

# 5. Python scripts must compile
while read -r py; do
  python3 -m py_compile "$py" 2>/dev/null || err "$py does not compile"
done < <(find skills -path '*/scripts/*.py' -not -path '*__pycache__*')

# 6. Stale references that must never reappear
# Some names are assembled at runtime so the guards (here and check 19) never match this file.
ce="$(printf '%s%s' 'compound' '-engineering')"
stale="$(printf '%s%s' 'hola' 'fly')|orchestrating-swarms|learnings-researcher|kieran-claude|${ce}-feat-python-plugin|BaronVonSario/${ce}-feat-python"
if grep -rIinE "$stale" --include='*.md' --include='*.sh' --include='*.py' --include='*.json' \
    agents commands skills scripts examples .claude-plugin CLAUDE.md README.md 2>/dev/null | grep -v 'scripts/validate.sh'; then
  err "stale references found (see above)"
fi

# 7. Component counts in plugin.json description must match the filesystem
agents_n=$(find agents -name '*.md' | wc -l | tr -d ' ')
commands_n=$(find commands -name '*.md' | wc -l | tr -d ' ')
skills_n=$(find skills -maxdepth 1 -mindepth 1 -type d | wc -l | tr -d ' ')
desc=$(grep -o '"description": "[^"]*"' .claude-plugin/plugin.json | head -1)
for pair in "$agents_n agents" "$commands_n commands" "$skills_n skills"; do
  echo "$desc" | grep -q "${pair}" || err "plugin.json description does not say '${pair}' (filesystem truth)"
done

# 8. Mods under mods/: manifest parses and names an existing hooks module
for manifest in mods/*/.claude-plugin/plugin.json; do
  [ -f "$manifest" ] || continue
  mod="$(dirname "$(dirname "$manifest")")"
  python3 - "$manifest" <<'PY' || err "$manifest: invalid JSON or missing name/version"
import json, sys
d = json.load(open(sys.argv[1]))
assert d.get("name") and d.get("version")
PY
  hooks="$mod/hooks/hooks.json"
  if [ -f "$hooks" ]; then
    mods_list=$(python3 -c 'import json,sys; [print(m) for m in json.load(open(sys.argv[1])).get("modules", [])]' "$hooks" 2>/dev/null) \
      || { err "$hooks: invalid JSON"; mods_list=""; }
    while read -r m; do
      [ -n "$m" ] || continue
      [ -f "$mod/hooks/$m" ] || err "$hooks: module '$m' does not exist"
    done <<<"$mods_list"
  fi
  # CI has no `claude`; skip silently there
  if command -v claude >/dev/null 2>&1; then
    claude plugin validate "$mod" >/dev/null 2>&1 || err "claude plugin validate failed for $mod"
  fi
done

# 9. Version consistency across plugin.json, marketplace, README and CHANGELOG
python3 - <<'PY' || err "version consistency check failed (see above)"
import glob, json, re, sys
bad = []
pv = json.load(open(".claude-plugin/plugin.json"))["version"]
mp = json.load(open(".claude-plugin/marketplace.json"))
entries = {p["name"]: p for p in mp["plugins"]}
root = entries.get(json.load(open(".claude-plugin/plugin.json"))["name"])
if not root:
    bad.append("marketplace.json has no root plugin entry matching plugin.json name")
elif root.get("version") != pv:
    bad.append(f"marketplace.json root version {root.get('version')} != plugin.json version {pv}")
v = json.load(open("package.json"))["version"]
if v != pv:
    bad.append(f"package.json version {v} != plugin.json version {pv}")
readme = open("README.md").read()
m = re.search(r"version-(\d+\.\d+\.\d+)-", readme)
if not m or m.group(1) != pv:
    bad.append(f"README.md badge version {m.group(1) if m else 'missing'} != plugin.json version {pv}")
m = re.search(r"\*\*Current version: (\d+\.\d+\.\d+)\*\*", readme)
if not m or m.group(1) != pv:
    bad.append(f"README.md 'Current version' {m.group(1) if m else 'missing'} != plugin.json version {pv}")
m = re.search(r"^## \[(\d+\.\d+\.\d+)\]", open("CHANGELOG.md").read(), re.M)
if not m or m.group(1) != pv:
    bad.append(f"CHANGELOG.md first heading {m.group(1) if m else 'missing'} != plugin.json version {pv}")
for f in glob.glob("mods/*/.claude-plugin/plugin.json"):
    d = json.load(open(f))
    e = entries.get(d.get("name"))
    if not e:
        bad.append(f"{f}: mod '{d.get('name')}' not in marketplace.json")
    elif e.get("version") != d.get("version"):
        bad.append(f"{f}: version {d.get('version')} != marketplace.json version {e.get('version')} for mod '{d.get('name')}'")
for b in bad:
    print("  " + b, file=sys.stderr)
sys.exit(1 if bad else 0)
PY

# 10. Command frontmatter: non-empty description (and name when set) on every command
while read -r f; do
  python3 - "$f" <<'PY' || err "$f: invalid command frontmatter (see above)"
import re, sys
t = open(sys.argv[1]).read()
m = re.match(r"---\n(.*?)\n---", t, re.S)
if not m:
    sys.exit(print(f"  {sys.argv[1]}: missing frontmatter block", file=sys.stderr) or 1)
fm = m.group(1)
d = re.search(r"^description:[ \t]*(.*)$", fm, re.M)
bad = []
if not d:
    bad.append("missing key: description")
elif not (d.group(1).strip() or re.search(r"^description:.*\n[ \t]+\S", fm, re.M)):
    bad.append("empty value: description")
n = re.search(r"^name:[ \t]*(.*)$", fm, re.M)
if n is not None and not n.group(1).strip():
    bad.append("empty value: name")
for b in bad:
    print(f"  {sys.argv[1]}: {b}", file=sys.stderr)
sys.exit(1 if bad else 0)
PY
done < <(find commands -name '*.md' | sort)

# 11. Skill size (< 20000 bytes) and description length (<= 1024 chars)
for md in skills/*/SKILL.md; do
  [ -f "$md" ] || continue
  size=$(wc -c < "$md" | tr -d ' ')
  [ "$size" -lt 20000 ] || err "$md: $size bytes (limit 20000)"
  python3 - "$md" <<'PY' || err "$md: description missing/empty or longer than 1024 characters"
import re, sys
t = open(sys.argv[1]).read()
m = re.match(r"---\n(.*?)\n---", t, re.S)
lines = m.group(1).split("\n") if m else []
val = ""
for i, l in enumerate(lines):
    if l.startswith("description:"):
        rest = l[len("description:"):].strip()
        if rest in (">", "|", ">-", "|-", ">+", "|+"):
            block = []
            for nxt in lines[i + 1:]:
                if nxt and not nxt[0].isspace():
                    break
                block.append(nxt.strip())
            val = " ".join(b for b in block if b)
        else:
            val = rest.strip("\"'")
        break
sys.exit(0 if 0 < len(val) <= 1024 else 1)
PY
done

# 12. Root plugin validates (CI has no `claude`; skip silently there)
if command -v claude >/dev/null 2>&1; then
  claude plugin validate . >/dev/null 2>&1 || err "claude plugin validate failed for root plugin"
fi

# 13. Dependency-check hook behaves (installed_plugins.json parsing, JSON output)
bash scripts/tests/check-dependencies.test.sh >/dev/null || err "scripts/tests/check-dependencies.test.sh failed"

# 14. Review/research agents: read-only (disallowedTools), focus_context preamble,
#     review agents preload the review-contract skill
for f in agents/review/*.md agents/research/*.md; do
  fm=$(awk 'NR==1&&/^---$/{inf=1;next} inf&&/^---$/{exit} inf{print}' "$f")
  dt=$(printf '%s\n' "$fm" | grep -m1 '^disallowedTools:')
  case "$dt" in *Edit*Write*) ;; *) err "$f: frontmatter needs 'disallowedTools:' listing Edit and Write" ;; esac
  grep -q '<focus_context>' "$f" || err "$f: body must mention <focus_context>"
  case "$f" in
    agents/review/*)
      printf '%s\n' "$fm" | grep -Eq '^skills:[[:space:]]*review-contract|^[[:space:]]+-[[:space:]]*review-contract[[:space:]]*$' \
        || err "$f: frontmatter skills must include review-contract" ;;
  esac
done

# 15. Stale tool names must not appear in commands, agents, skills
stale=$(grep -rnE 'TodoWrite|MultiEdit|Task tool' commands agents skills || true)
[ -z "$stale" ] || err "stale tool names (use Agent, Edit, task list):
$stale"

# 16. Reference integrity: slash commands, superpowers:<skill>, py-micro-superpowers:<skill>
#     and py-micro-superpowers:<dir>:<agent> must exist; flat agent refs fail
python3 - <<'PY' || fail=1
import glob, os, re, sys
SP = {"brainstorming","diagnosing-superpowers","dispatching-parallel-agents","executing-plans",
      "finishing-a-development-branch","receiving-code-review","requesting-code-review",
      "subagent-driven-development","systematic-debugging","test-driven-development",
      "using-git-worktrees","using-superpowers","verification-before-completion",
      "writing-plans","writing-skills"}
BUILTIN = {"plugin","model","setup","services","code-review","simplify","init","clear","config",
           "plan","review"}  # plan/review: Claude Code built-ins (CLAUDE.md/README explain the workflows: prefix)
skills = {os.path.basename(os.path.dirname(f)) for f in glob.glob("skills/*/SKILL.md")}
agents = {}  # name -> dir, from agents/<dir>/<name>.md
for f in glob.glob("agents/*/*.md"):
    agents[os.path.basename(f)[:-3]] = os.path.basename(os.path.dirname(f))
agent_refs = {f"{d}:{n}" for n, d in agents.items()}
cmds = set()  # a command is typable only under its frontmatter name when set, else its file stem
for f in glob.glob("commands/**/*.md", recursive=True):
    m = re.match(r"---\n(.*?)\n---", open(f, encoding="utf-8").read(), re.S)
    nm = re.search(r"^name:[ \t]*(\S+)", m.group(1), re.M) if m else None
    cmds.add(nm.group(1).strip("\"'") if nm else os.path.basename(f)[:-3])
valid_slash = cmds | skills | BUILTIN
files = glob.glob("commands/**/*.md", recursive=True) + glob.glob("agents/**/*.md", recursive=True) \
      + glob.glob("skills/**/*.md", recursive=True) + ["README.md", "CLAUDE.md"]
bad = False
def fail(f, n, msg):
    global bad
    bad = True
    print(f"FAIL: {f}:{n}: {msg}", file=sys.stderr)
for f in sorted(files):
    in_fence, fence_ch, fence_len = False, "", 0
    prev_table = False
    route_table = False  # current table has a Route/Endpoint header: its backticked paths are URLs
    for n, line in enumerate(open(f, encoding="utf-8"), 1):
        fm = re.match(r"\s*(`{3,}|~{3,})", line)
        if fm:
            mark = fm.group(1)
            if not in_fence:
                in_fence, fence_ch, fence_len = True, mark[0], len(mark)
            elif mark[0] == fence_ch and len(mark) >= fence_len and not line.strip().strip(fence_ch):
                in_fence = False
            prev_table = False
            continue
        is_row = line.lstrip().startswith("|")
        if is_row and not prev_table:
            route_table = bool(re.search(r"Route|Endpoint", line))
        prev_table = is_row
        if in_fence:
            # fenced: only a line that starts with a slash command (not /tmp/x, URLs, GET /x)
            # a regex literal (/not found|x/) is not an invocation: its first
            # slash-delimited segment contains `|` or it is closed by another `/`
            m = re.match(r"\s*/([A-Za-z][\w:-]*)(?:\s|$)", line)
            seg = line.strip()[1:].split("/", 1)
            regex = (len(seg) > 1 and "|" in seg[0]) or line.strip().rstrip(",;)").endswith("/")
            if m and not regex and m.group(1) not in valid_slash:
                fail(f, n, f"unknown slash command /{m.group(1)} in code fence")
        else:
            for m in re.finditer(r"`/([A-Za-z][\w:-]*)(?:\s[^`]*)?`", line):
                if is_row and route_table and ":" not in m.group(1):
                    continue  # URL path in a Route/Endpoint table
                if m.group(1) not in valid_slash:
                    fail(f, n, f"unknown slash command /{m.group(1)}")
        for m in re.finditer(r"(?<![\w-])superpowers:([a-z][a-z0-9-]*)", line):
            if m.group(1) not in SP:
                fail(f, n, f"unknown superpowers skill superpowers:{m.group(1)}")
        for m in re.finditer(r"py-micro-superpowers:([a-z][a-z0-9-]*)(?::([a-z][a-z0-9-]*))?", line):
            head, tail = m.group(1), m.group(2)
            if tail:
                if f"{head}:{tail}" not in agent_refs:
                    fail(f, n, f"unknown plugin agent py-micro-superpowers:{head}:{tail} (no agents/{head}/{tail}.md)")
            elif head in skills:
                pass
            elif head in agents:
                fail(f, n, f"flat agent ref py-micro-superpowers:{head} is not a valid subagent_type; "
                           f"use py-micro-superpowers:{agents[head]}:{head}")
            else:
                fail(f, n, f"unknown plugin ref py-micro-superpowers:{head}")
sys.exit(1 if bad else 0)
PY

# 17. No hardcoded config dir (only ${CLAUDE_CONFIG_DIR:-$HOME/.claude} is allowed)
#     Per occurrence: strip the allowed form, then flag any remaining ~/.claude,
#     $HOME/.claude, ${HOME}/.claude or "$HOME"/.claude. Only scripts/tests/ is exempt.
hard=$(grep -rnE '(~|\$HOME|\$\{HOME\}|"\$HOME")/\.claude' commands agents skills scripts \
  --exclude=validate.sh \
  | grep -v '^scripts/tests/' \
  | sed 's|\${CLAUDE_CONFIG_DIR:-\$HOME/\.claude}||g' \
  | grep -E '(~|\$HOME|\$\{HOME\}|"\$HOME")/\.claude' || true)
[ -z "$hard" ] || err "hardcoded config dir (use \${CLAUDE_CONFIG_DIR:-\$HOME/.claude}):
$hard"

# 18. Skill conventions: description starts with "Use when", is <= 1024 chars, no model: key
for md in skills/*/SKILL.md; do
  [ -f "$md" ] || continue
  while read -r problem; do
    [ -n "$problem" ] && err "$md: $problem"
  done < <(python3 - "$md" <<'PY'
import re, sys
t = open(sys.argv[1]).read()
m = re.match(r"---\n(.*?)\n---", t, re.S)
lines = m.group(1).split("\n") if m else []
val = ""
for i, l in enumerate(lines):
    if l.startswith("description:"):
        rest = l[len("description:"):].strip()
        if rest in (">", "|", ">-", "|-", ">+", "|+"):
            block = []
            for nxt in lines[i + 1:]:
                if nxt and not nxt[0].isspace():
                    break
                block.append(nxt.strip())
            val = " ".join(b for b in block if b)
        else:
            val = rest.strip("\"'")
        break
if not val.startswith("Use when"):
    print("description must start with 'Use when'")
if len(val) > 1024:
    print(f"description is {len(val)} characters (limit 1024)")
if any(l.startswith("model:") for l in lines):
    print("frontmatter must not set model:")
PY
)
done

# 19. Leftovers: the whole-word fixed list below (JS file extension, the TS language, Apple's
#     language, the Ruby framework, the upstream project's name), plus every old name in the
#     left column of skills/setup/references/legacy-names.md (parsed, so the guard follows the
#     table). Removed/renamed names may live only in that table, CHANGELOG.md and docs/
#     (neither is scanned). mods/ is not scanned: TS is legitimate there.
#     The fixed words are assembled at runtime so this file never matches itself.
python3 - <<'PY' || err "leftover names found (see above)"
import hashlib, os, re, sys
LEGACY = "skills/setup/references/legacy-names.md"
# README fork-credit line (names the upstream project and its URL), exempt by exact content.
EXEMPT_LINES = {("README.md", "b55842bbe8723a54af7132503b4c7aaec948d4be24a35ea915f5739e70a1162a")}
fixed = ["type" + "script", "sw" + "ift", "ra" + "ils", "compound" + "-engineering"]
js_ext = r"(?<!\bindex)\." + "j" + "s"  # no leading \b: also catches the bare extension; index.* is the OpenCode adapter
old = []
in_table = False
for line in open(LEGACY, encoding="utf-8"):
    if not line.lstrip().startswith("|"):
        if in_table:
            break
        continue
    in_table = True
    first = line.strip().strip("|").split("|")[0].strip()
    if first.lower() == "old name" or set(first) <= set("-: "):
        continue
    old += [n.strip().strip("`") for n in first.split(",") if n.strip()]
if not old:
    sys.exit(print(f"  {LEGACY}: no old names parsed from the table", file=sys.stderr) or 1)
# Fixed words use plain \b, so "guardrails" passes; the trailing \b lets ".json" pass. Legacy
# names treat '-' and '_' (and a leading '.') as part of the name, so an old name does not match
# inside a longer one (old-name-suffix), but a file name with an extension (old-name.md) does.
pat = re.compile(r"\b(?:" + "|".join(fixed) + r")\b|" + js_ext + r"\b"
                 + r"|(?<![\w.-])(?:" + "|".join(re.escape(n) for n in old) + r")(?![\w-])", re.I)
roots = ["commands", "agents", "skills", "scripts", "examples", "README.md", "CLAUDE.md"]
paths = []
for r in roots:
    if os.path.isfile(r):
        paths.append(r)
    for d, dirs, files in os.walk(r):
        dirs[:] = sorted(x for x in dirs if x not in ("node_modules", "__pycache__") and not x.startswith("."))
        paths += [os.path.join(d, f) for f in sorted(files)]
bad = False
for p in paths:
    if p == LEGACY:
        continue
    m = pat.search(p)  # a leftover file or directory name (agents/review/<old-name>.md)
    if m:
        bad = True
        print(f"  {p}: path contains '{m.group(0)}'", file=sys.stderr)
    try:
        text = open(p, encoding="utf-8").read()
    except (UnicodeDecodeError, OSError):
        continue
    for n, line in enumerate(text.splitlines(), 1):
        m = pat.search(line)
        if not m:
            continue
        if (p, hashlib.sha256(line.strip().encode()).hexdigest()) in EXEMPT_LINES:
            continue
        bad = True
        print(f"  {p}:{n}: '{m.group(0)}': {line.strip()[:120]}", file=sys.stderr)
sys.exit(1 if bad else 0)
PY

# 20. Prompt patterns that current models do worse with: routing dialogues in an agent body (only
#     the dispatched agent reads them) and scripted-reasoning tags
dated=$(grep -rnE '^[[:space:]]*</?examples?>' agents || true)
dated+=$(grep -rnE '</?(thinking|scratchpad|brainstorm)>' agents commands skills || true)
[ -z "$dated" ] || err "dated prompt patterns (see CLAUDE.md, Writing prompts):
$dated"

# 21. OpenCode adapter registers every component
if command -v node >/dev/null 2>&1; then
  node scripts/tests/opencode-adapter.test.mjs >/dev/null || err "scripts/tests/opencode-adapter.test.mjs failed"
fi

if [ "$fail" -ne 0 ]; then
  echo; echo "Validation FAILED." >&2; exit 1
fi
echo "Validation passed: $agents_n agents, $commands_n commands, $skills_n skills."
