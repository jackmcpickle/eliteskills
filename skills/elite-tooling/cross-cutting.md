# Cross-Cutting Offers

Toolchain, git hooks, commits, agent hooks, agent instructions, and secrets. Workflows: [github-actions.md](github-actions.md). Custom rules: [ast-grep.md](ast-grep.md).

## Toolchain: mise

A committed `mise.toml` pins every runtime, package manager, and CLI tool, plus env vars, so local shells, CI, git hooks, and agent sessions run the same versions.

```toml
[tools]
node = "24"
pnpm = "10"
lefthook = "<version>"
actionlint = "<version>"
zizmor = "<version>"
ast-grep = "<version>"
gitleaks = "<version>"

[env]
_.file = ".env.local"   # untracked, per developer

[tasks]
verify = "pnpm fmt:check && pnpm lint && pnpm typecheck && pnpm test"
```

- Pin exact versions: `mise use --pin <tool>@<version>`. Run `mise lock` and commit `mise.lock` (download URLs and checksums). CI installs with `mise install --locked`.
- Check a tool's name with `mise registry <tool>`. For tools not in the registry, use the `npm:`, `github:`, `aqua:`, or `pipx:` backend.
- Setup docs (README, `AGENTS.md`) say `mise install` and nothing else.
- CI: `jdx/mise-action` (SHA-pinned) installs everything, cached. Remove `actions/setup-node`, `pnpm/action-setup`, and the other per-language setup actions.
- Git and agent hooks run in shells that haven't activated mise. Call tools via `mise x -- <tool>` or `mise run <task>`.
- A `verify` task gives every repo and every agent one entry point.

## Git Hooks

| Offer                                                    | When                                                                         |
| -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `lefthook` (Go, simple YAML, `{staged_files}`, parallel) | Default for JS/TS repos                                                      |
| `prek` (Rust drop-in for pre-commit)                     | Polyglot repos, or one that already has `.pre-commit-config.yaml`. Still 0.x |
| husky + lint-staged                                      | Keep only where it already works well                                        |

Hooks run fast checks on staged files only: format, lint, secrets, commit message. Typecheck and tests stay in CI and the agent Stop hook.

```yaml
# lefthook.yml
pre-commit:
    parallel: true
    jobs:
        - name: format
          glob: '*.{js,ts,tsx,astro,json,css}'
          run: mise x -- pnpm exec oxfmt {staged_files}
          stage_fixed: true
        - name: lint
          glob: '*.{js,ts,tsx}'
          run: mise x -- pnpm exec oxlint {staged_files}
        - name: secrets
          run: mise x -- gitleaks git --staged --no-banner
commit-msg:
    jobs:
        - run: mise x -- pnpm exec commitlint --edit {1}
```

Install with `mise x -- lefthook install` (add it to `prepare` or a mise `postinstall` hook). Check each tool's flags with `--help` when wiring it in.

## Conventional Commits

| Offer                                            | When                                                       |
| ------------------------------------------------ | ---------------------------------------------------------- |
| `commitlint` + `@commitlint/config-conventional` | JS repos                                                   |
| `cocogitto` (`cog verify`, Rust)                 | Polyglot repos                                             |
| `amannn/action-semantic-pull-request`            | Always, with squash merge: the PR title becomes the commit |

Release tooling that reads the commits, offered only if the repo publishes versions: semantic-release (fully automatic), release-please (release PRs), changesets (JS monorepos, intent files), git-cliff (changelog only).

```yaml
name: pr-title
on:
    pull_request_target:
        types: [opened, edited, synchronize]
permissions:
    pull-requests: read
jobs:
    title:
        runs-on: ubuntu-latest
        timeout-minutes: 2
        steps:
            - uses: amannn/action-semantic-pull-request@<sha> # vX.Y.Z
              env:
                  GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

This job only reads the title, so `pull_request_target` is safe here. It must never check out PR code.

## Agent Hooks

Give agents the feedback a pre-commit hook gives, at edit time: format and lint each file they edit, and block stopping while the typecheck or affected tests fail.

Claude Code, `.claude/settings.json`:

```json
{
    "hooks": {
        "PostToolUse": [
            {
                "matcher": "Edit|Write|MultiEdit",
                "hooks": [
                    {
                        "type": "command",
                        "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/check-file.sh"
                    }
                ]
            }
        ],
        "Stop": [
            {
                "hooks": [
                    {
                        "type": "command",
                        "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/verify.sh"
                    }
                ]
            }
        ]
    }
}
```

`.claude/hooks/check-file.sh`: format then lint the one file. Exit 2 sends stderr back to the agent.

```bash
#!/usr/bin/env bash
eval "$(mise env -s bash)"
f=$(jq -r '.tool_input.file_path // empty')
[[ -f "$f" ]] || exit 0
case "$f" in
  *.ts|*.tsx|*.js|*.jsx|*.astro) out=$(pnpm exec oxfmt "$f" 2>&1 && pnpm exec oxlint "$f" 2>&1) ;;
  *) exit 0 ;;
esac
[[ $? -eq 0 ]] || { echo "$out" >&2; exit 2; }
```

`.claude/hooks/verify.sh`: typecheck and tests affected by everything on the branch, committed or not, compared against the merge base so committing doesn't skip it. It exits early when already continuing from this hook, to avoid a loop.

```bash
#!/usr/bin/env bash
eval "$(mise env -s bash)"
[[ $(jq -r '.stop_hook_active') == true ]] && exit 0
base=$(git merge-base HEAD "$(git symbolic-ref --short refs/remotes/origin/HEAD)")
git diff --quiet "$base" && [[ -z $(git ls-files --others --exclude-standard) ]] && exit 0
out=$(pnpm typecheck 2>&1 && pnpm vitest run --changed "$base" 2>&1) || { echo "$out" | tail -40 >&2; exit 2; }
```

Use the repo's own script names. Keep PostToolUse under about 2 seconds: one file, nothing project-wide.

| Agent     | File                   | Notes                                                                  |
| --------- | ---------------------- | ---------------------------------------------------------------------- |
| Codex CLI | `.codex/hooks.json`    | Claude-like events; the same scripts work                              |
| Cursor    | `.cursor/hooks.json`   | `afterFileEdit` can't send feedback, so format only; `stop` for verify |
| Copilot   | `.github/hooks/*.json` | No Stop event; rely on CI                                              |

Check each agent's current hook docs before wiring; the formats change.

## Agent Instructions and Project Skills

- `AGENTS.md` at the root: setup, verify, test, and lint commands; where code goes; conventions the linter can't check. Keep it short.
- `CLAUDE.md` contains `@AGENTS.md` plus anything Claude-only.
- Project skills live in `.agents/skills/<name>/SKILL.md`, with `.claude/skills/<name>` symlinked to each.
- Offer a skill only for a repeated, repo-specific workflow the agent gets wrong without it (new endpoint, migration, feature flag, release). One skill per PR.

## Secrets

`gitleaks` in the pre-commit hook; a secret scanner in CI (Trivy's `secret` scanner, or `trufflehog --results=verified` for live-credential checks). Turn on GitHub push protection where available.

## Small Extras

Offer only when they fit: `typos` (spell check code and docs), `dprint` (Markdown, YAML, TOML formatting).
