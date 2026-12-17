#!/usr/bin/env bash
# Close rate per Sonar rule, over N items.
#
# The question this answers is not "how many attempts did the crew make" but "how many issues did it actually
# close", broken down by rule. The six-hour run plan follows that number, not the issue count.
#
# Resumable: measured-keys.txt holds the items already attempted, and each result is one CSV line. Killing this
# and starting it again continues where it stopped instead of re-paying for finished items.
set -u
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.local/bin:$HOME/.npm-global/bin:$PATH"
export GEMINI_API_KEY="$(cat "$HOME/.nightjury/gemini.key")"
export TIRION_BUILD_PROVIDER_PROFILE=google
export TIRION_MODEL="${TIRION_MODEL:-gemini-3.5-flash-lite}"
export PROSECUTOR_MODEL="${PROSECUTOR_MODEL:-gemini-3.5-flash-lite}"
export MAX_ATTEMPTS="${MAX_ATTEMPTS:-1}"
export GATE_DEADLINE_MS="${GATE_DEADLINE_MS:-300000}"

N="${N:-10}"
OUT="${OUT:-measure/close-rate.csv}"
DONE="${DONE:-measure/measured-keys.txt}"
mkdir -p measure
[[ -f "$OUT" ]] || echo "issue_key,rule,file,line,outcome,prosecutor,issue_after_merge,commit,merge,run" > "$OUT"
touch "$DONE"

python3 - "$N" "$DONE" <<'PY' > /tmp/measure-keys.txt
import json, os, subprocess, sys
n = int(sys.argv[1]); done = set(open(sys.argv[2]).read().split())
tok = open(os.path.expanduser("~/.nightjury/sonar.token")).read().strip()
# Volume rules first: the mechanical ones are what a night has to close to be worth anything.
rules = ["Web:InputWithoutLabelCheck", "typescript:S8786", "Web:S6850", "javascript:S9383"]
picked = []
for rule in rules:
    out = subprocess.run(["curl", "-s", "-u", f"{tok}:",
        f"https://sonarcloud.io/api/issues/search?componentKeys=vanshwadhwa24_marked&rules={rule}&resolved=false&ps=20"],
        capture_output=True, text=True).stdout
    for issue in json.loads(out).get("issues", []):
        if issue["key"] in done:
            continue
        # Fixture issues are not work: 44 of marked's open issues are HTML test fixtures where a <input> has no
        # label, and editing the fixture would weaken the test rather than fix the code. Measure only source files.
        component = issue.get("component", "").split(":")[-1]
        if component.startswith("test/") or not component.endswith((".ts", ".js", ".mjs")):
            continue
        picked.append(issue["key"])
        if len(picked) >= n:
            break
    if len(picked) >= n:
        break
print("\n".join(picked))
PY

while read -r key; do
  [[ -z "$key" ]] && continue
  echo "=== $key $(date -Is)" | tee -a /tmp/measure.log
  node src/cli.ts --issue "$key" --until=verify >> /tmp/measure.log 2>&1
  run=$(ls -dt runs/run-* | head -1)
  python3 - "$key" "$run" "$OUT" "$DONE" <<'PY'
import json, os, sys
key, run, out, done = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
try:
    s = json.load(open(os.path.join(run, "state.json")))
except Exception:
    s = {}
w = s.get("workItem") or {}
row = [
    key,
    w.get("ruleKey", "?"),
    w.get("filePath", "?"),
    str(w.get("lineRange", "?")),
    s.get("outcome", "no_state"),
    s.get("prosecutorVerdict", "-"),
    s.get("issueStatusAfterMerge", "-"),
    (s.get("commitSha") or "-")[:8],
    (s.get("mergeSha") or "-")[:8],
    os.path.basename(run),
]
with open(out, "a") as fh:
    fh.write(",".join(str(c) for c in row) + "\n")
with open(done, "a") as fh:
    fh.write(key + "\n")
print("recorded", ",".join(str(c) for c in row))
PY
done < /tmp/measure-keys.txt
