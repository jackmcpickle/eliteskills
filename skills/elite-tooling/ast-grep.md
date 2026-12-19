# Custom Rules with ast-grep

ast-grep (`ast-grep` or `sg`) matches code by syntax tree, so a rule can say "this call, with this argument shape" without regex false positives. It supports TypeScript, TSX, JavaScript, HTML, CSS, YAML, JSON, Bash, and more.

Offer it when the repo has a rule its linter can't express:

- **Repo convention:** no `fetch` outside `src/api/`, no D1 queries outside repositories, routes return DTOs not persistence models
- **Banned API or migration:** an old SDK call, `moment`, `new Date()` where the domain uses an injected clock
- **Codemod for a fix PR:** `--rewrite` turns hundreds of hand fixes into one mechanical PR

Rules the linter already has stay in the linter.

## Setup

```bash
mise use --pin ast-grep
ast-grep new          # sgconfig.yml, rules/, rule-tests/, utils/
ast-grep new rule
```

Keep it all under one directory, such as `tools/ast-grep/`, with `sgconfig.yml` pointing there.

## Rule

```yaml
# rules/no-direct-fetch.yml
id: no-direct-fetch
language: TypeScript
severity: error
message: Call the API client in src/api, not fetch.
note: The client adds auth, retries, and error mapping. See AGENTS.md.
files:
    - 'src/**'
ignores:
    - 'src/api/**'
rule:
    pattern: fetch($$$ARGS)
```

A `fix:` must keep behaviour identical for every input. If it only holds for some values (`a && a()` → `a?.()` differs when `a` is `false`), leave `fix:` out and fix each match by hand.

```yaml
id: optional-call
language: TypeScript
severity: warning
message: Use optional chaining instead of a null check before the call.
rule:
    pattern: if ($F != null) { $F($$$ARGS); }
constraints:
    F:
        kind: identifier # a member expression would be evaluated twice before, once after
fix: '$F?.($$$ARGS);'
```

## Test Every Rule

```yaml
# rule-tests/no-direct-fetch-test.yml
id: no-direct-fetch
valid:
    - "apiClient.get('/bookings')"
invalid:
    - "fetch('/bookings')"
```

Run `ast-grep test`. Accept snapshots with `ast-grep test -U` only after reading them.

## Run It

- Local: `ast-grep scan`. Rewrite: `ast-grep scan --update-all`, in its own rewrite PR.
- CI: `mise x -- ast-grep test && mise x -- ast-grep scan --format github`, or `--format sarif` uploaded to code scanning.
- Pre-commit: `ast-grep scan {staged_files}`. It is fast enough.
- Agent hook: add `ast-grep scan "$f"` to `check-file.sh` so agents see repo rules as they edit.
- Ad hoc: `ast-grep -p '<pattern>' -l ts src` is a structural grep for finding every call site before a refactor.

## PR Split

Tooling PR: config, one or two rules with tests, CI job, rules at `warning`. Fix or rewrite PRs: one rule each. Gate PR: `severity: error`, or run CI with `--error`.
