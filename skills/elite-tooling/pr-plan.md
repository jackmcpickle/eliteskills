# PR Plan

Every accepted offer becomes one or more small PRs. Each PR does exactly one kind of change: adds tooling, rewrites code, or tightens a gate.

## Rules

- **Tooling PRs change no source files.** They add the tool, its config, the script, and a CI job. Existing violations are baselined, suppressed, or reported as warnings so CI stays green.
- **Fix PRs change only source files**, for one rule, flag, or directory. Keep hand fixes under about 400 changed lines. A mechanical rewrite (formatter, `--fix`, codemod) can be any size if it is the only thing in the PR; put the command in the body so the reviewer reruns it instead of reading it.
- **Gate PRs** flip warnings to errors, delete the baseline, or make a CI job required. They come last, once the fix PRs have merged.
- **Add each mechanical rewrite's commit SHA to `.git-blame-ignore-revs`** in the next PR.
- **One stack per PR** in a polyglot repo, so the owners of that stack review it.
- **Conventional titles** (`build:`, `ci:`, `chore:`, `refactor:`, `style:`, `test:`), even before the commit gate exists.
- Each PR body says what it unblocks next and links the plan.

## Order

Independent tracks run in parallel. Within a track, go in order.

| #   | Track              | PRs                                                                                                                                                                                                                                        |
| --- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Toolchain          | `mise.toml` + `mise.lock`; CI switches to `jdx/mise-action`; old version files and setup actions removed. Every later PR adds its tools here                                                                                               |
| 2   | Supply chain       | Package manager hardening (release age, blocked install scripts, frozen lockfile, exact versions), then dependency bot cooldown                                                                                                            |
| 3   | Format             | (a) formatter + config, CI check report-only. (b) one mechanical reformat. (c) blame-ignore and make the check required                                                                                                                    |
| 4   | Lint               | (a) swap or add linter with strict config and baseline; CI fails on new violations only. (b…n) one PR per rule or directory, autofix first, hand fixes after. (last) delete the baseline                                                   |
| 5   | Types              | (a) compiler upgrade, no new flags. (b) per strict flag: report-only `tsconfig.next.json` job, source-only fix PRs, then a gate PR moving the flag into `tsconfig.json`                                                                    |
| 6   | Tests              | (a) runner migration, tests unchanged except imports and API names. (b) coverage reporting, no threshold. (c) coverage ratchet and mutation testing on domain code. (d…n) missing test types, critical paths first (see **elite-testing**) |
| 7   | Dead code          | knip report-only, fix PRs by category, then required                                                                                                                                                                                       |
| 8   | Git hooks          | One PR, after 3–4: format and lint staged files, conventional message, secrets                                                                                                                                                             |
| 9   | Commits            | Commit message lint plus PR-title check. Then release tooling, if the repo publishes                                                                                                                                                       |
| 10  | Agent hooks        | After 3–5: format and lint on edit, typecheck plus affected tests on Stop                                                                                                                                                                  |
| 11  | Agent instructions | `AGENTS.md` (with `CLAUDE.md` importing it) naming the verify commands, then one PR per project skill                                                                                                                                      |
| 12  | GitHub Actions     | See [github-actions.md](github-actions.md#pr-split)                                                                                                                                                                                        |
| 13  | Custom rules       | After 4: ast-grep config with tested rules at warning, one fix PR per rule, then error. See [ast-grep.md](ast-grep.md)                                                                                                                     |

Fix PRs within the lint and type tracks can merge in any order once their tooling PR has merged. Say so in the plan so several people can take them at once.

## Plan Format

Write the plan to `docs/tooling-plan.md` only if the user wants it in the repo; otherwise `${TMPDIR:-/tmp}/elite-tooling-plan-<repo>.md`. One row per PR:

```markdown
| #   | Track        | Title                               | Kind    | Depends on | Size           |
| --- | ------------ | ----------------------------------- | ------- | ---------- | -------------- |
| 1   | Toolchain    | build: pin toolchain with mise      | tooling | -          | S              |
| 2   | Supply chain | build: harden pnpm installs         | tooling | 1          | S              |
| 3a  | Format       | build: add oxfmt with CI check      | tooling | -          | S              |
| 3b  | Format       | style: format repository with oxfmt | rewrite | 3a         | L (mechanical) |
| 4a  | Lint         | build: replace ESLint with oxlint   | tooling | -          | M              |
| 4b  | Lint         | refactor: fix no-unused-vars        | fix     | 4a         | M              |
```

Kind is `tooling`, `rewrite`, `fix`, or `gate`. Under the table, give each PR two lines: what changes, and the command a reviewer runs to verify it.

## State

`$(git rev-parse --git-common-dir)/elite-tooling/state.json`: one per repo, shared by every worktree, never committed. The plan table is the human view; the state file wins when they disagree.

```json
{
    "accepted_offers": ["oxlint", "mise"],
    "declined": [{ "offer": "oxfmt", "reason": "beta" }],
    "plan": [
        {
            "id": "1",
            "track": "Toolchain",
            "depends_on": [],
            "status": "merged",
            "pr": 101
        },
        {
            "id": "4a",
            "track": "Lint",
            "depends_on": [],
            "status": "open",
            "pr": 104
        },
        {
            "id": "4b",
            "track": "Lint",
            "depends_on": ["4a"],
            "status": "planned",
            "pr": null
        }
    ],
    "baseline_counts": {
        "oxlint:no-unused-vars": 37,
        "tsc:noUncheckedIndexedAccess": 212
    }
}
```

`status`: `planned` | `in-progress` | `open` | `merged` | `closed` | `dropped`. Arrays replace whole, so always send the full `plan`; mark rows `dropped` rather than removing them. `baseline_counts` keys are `<tool>:<rule or flag>`.

Patch with a JSON merge patch (null deletes a key):

```bash
f="$(git rev-parse --git-common-dir)/elite-tooling/state.json"; mkdir -p "$(dirname "$f")"; [ -f "$f" ] || echo '{}' >"$f"
jq --argjson p '<patch>' 'def mp($q): if ($q|type) != "object" then $q else reduce ($q|keys_unsorted[]) as $k ((if type == "object" then . else {} end); if $q[$k] == null then del(.[$k]) else .[$k] |= mp($q[$k]) end) end; mp($p)' "$f" >"$f.tmp" && mv "$f.tmp" "$f"
```

On resume, trust no `status` on its own. Re-run the inventory, check each PR with `gh pr view <pr> --json state,mergedAt`, re-measure the `baseline_counts` a merged PR touched, and report: merged PRs, closed PRs, rows `in-progress` with no PR (look for the branch or an open PR before creating another), and drift (tools added or removed outside the plan, counts that moved). Confirm with the user before starting the next PR.
