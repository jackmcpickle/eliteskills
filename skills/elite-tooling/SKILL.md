---
name: elite-tooling
description: Audit a repo's tooling and CI, then plan the upgrade as small PRs. Use when asked to "audit tooling", "audit CI", "modernise our tooling", "tighten linting", "ESLint to oxlint", "Jest to Vitest", "set up mise", "pre-commit hooks", "agent hooks", "harden pnpm", "review GitHub Actions", "pin actions", or "custom lint rules".
version: 1.0.0
---

# Tooling Audit

Find what a repo is missing in each area below, offer the current best tool for it, and turn the accepted offers into a sequence of small PRs. Tooling, code fixes, and the gate always land in separate PRs.

Designing a new pipeline or deployment strategy is **elite-deploy**. Choosing which tests to write is **elite-testing**.

## Areas

| Area               | Good looks like                                                                                                                                             |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Toolchain          | `mise.toml` + `mise.lock` pin every runtime, package manager, and CLI; `mise install` is the whole setup; CI installs from it                               |
| Lint               | Strict rules, fast engine, CI fails on new violations                                                                                                       |
| Types              | Strictest flags the stack offers; `tsc --noEmit` in CI                                                                                                      |
| Format             | One formatter, checked in CI                                                                                                                                |
| Tests              | Test types match risk, fast runner, coverage in CI, mutation score on domain code (see **elite-testing**)                                                   |
| Dead code          | Unused files, exports, and dependencies fail CI                                                                                                             |
| Git hooks          | Format, lint, secrets, and commit message on staged files, in a few seconds                                                                                 |
| Agent hooks        | Format and lint each file an agent edits; typecheck and affected tests before it stops                                                                      |
| Agent instructions | `AGENTS.md` names the verify commands; project skills for repeated repo-specific workflows                                                                  |
| Commits            | Conventional commit hook plus a PR-title check                                                                                                              |
| Supply chain       | Release-age delay, install scripts blocked by default, frozen lockfile, exact versions, bot cooldown                                                        |
| GitHub Actions     | Actions pinned by SHA, least-privilege permissions, no injection or dangerous triggers, zizmor + actionlint, vulnerability scan with SARIF, required checks |
| Custom rules       | Repo conventions and banned APIs the linter cannot express are tested ast-grep rules in CI                                                                  |

## Workflow

The rollout spans sessions, so progress lives in a state file outside the worktree: `$(git rev-parse --git-common-dir)/elite-tooling/state.json`. Schema and patch command: [pr-plan.md](pr-plan.md#state). Read the state, not the transcript.

0. **Resume.** If the state file exists: re-run the inventory, check each `plan[].pr` with `gh pr view`, report merged, closed, and drifted PRs, patch the state, and continue from the next PR whose dependencies have merged.
1. **Inventory.** Run `bash scripts/inventory.sh [repo]` from this skill's directory. It lists stacks, configs, hooks, agent files, CI workflows, unpinned actions, and workflows without `permissions:`. Then read the configs and workflows it found.
2. **Measure.** Run the existing lint, typecheck, format check, and tests once. Record the failure count per rule or flag; these size the fix PRs and become `baseline_counts`. Dry-run each proposed tool without writing config to count what it would flag. Resolve an exact version first (`npm view oxlint version`) and run that pin (`npx oxlint@<x.y.z>`, `npx oxfmt@<x.y.z> --check`, `npx knip@<x.y.z>`). Skip anything slower than a few minutes and say so.
3. **Score.** Give every area one status, with the file or command output as evidence:
    - **Missing**: nothing in place
    - **Outdated**: works, but a better tool is now the standard
    - **Weak**: present but loose, or not enforced in CI
    - **Good**: leave it alone
4. **Offer.** For each area not Good: the default offer, its fallback, what changes, and the PR count. Take them from:
    - [js-ts.md](js-ts.md): lint, format, types, tests, dead code, package manager hardening
    - [cross-cutting.md](cross-cutting.md): toolchain, git hooks, commits, agent hooks, agent instructions, secrets
    - [github-actions.md](github-actions.md): workflow review, SHA pinning, zizmor, actionlint, scanning
    - [ast-grep.md](ast-grep.md): custom rules and codemods

    Flag offers that are beta or 0.x and give the stable fallback. Check the current version with the registry (`npm view <pkg> version`, `gh release view -R <repo>`) before quoting one; the references age.

5. **Agree.** Ask which offers to take, which fallbacks to use, and which to skip. Change nothing until the user agrees. Patch `accepted_offers`, `declined`, and `baseline_counts`.
6. **Plan.** Split accepted offers into PRs with [pr-plan.md](pr-plan.md). Show the plan table and mark the PRs that can run in parallel. Patch `plan` with every row `planned`.
7. **Implement**, only when asked: one branch per PR, a worktree each when several are in flight. Each PR body names the next PR in its track. Patch the row `in-progress` before branching, `open` with `pr` once created, `merged` when it lands. Stop after each PR opens unless the user asked for the whole track.

The audit is done when every area in every stack has a status with evidence, and every non-Good area has an offer or a reason it is not offered.

## Report Format

```markdown
# Tooling audit: <repo>

Stacks: <JS/TS (pnpm), Astro, Cloudflare Workers, ...>

| Area         | Status   | Evidence                          | Offer                                | PRs                        |
| ------------ | -------- | --------------------------------- | ------------------------------------ | -------------------------- |
| Lint         | Outdated | ESLint 9, 412 warnings, not in CI | oxlint type-aware (fallback: Biome)  | 1 tooling + 6 fix + 1 gate |
| Supply chain | Weak     | pnpm 10, no release age           | pnpm settings in pnpm-workspace.yaml | 1                          |

## Offers

<one short paragraph per offer: what changes, what the team gives up, risk>

## Not offered

<Good areas, and tools deliberately not recommended, with the reason>
```

Write the report in the conversation. When it is long, also save it to `${TMPDIR:-/tmp}/elite-tooling-<repo>.md`.

## Rules

- Offer the stack's newest fast, strict tool that is gaining adoption (Rust or Go where ready). For a swap, list the rules the team relies on that the new tool lacks.
- A Good tool stays, even when something newer exists.
- Use mise for every runtime and CLI. Offer to replace nvm, `.nvmrc`, Volta, Corepack, and asdf. Every tool a later PR adds goes into `mise.toml`.
- Every one-off tool run names an exact version (`npx <pkg>@<x.y.z>`, `mise x <tool>@<x.y.z> --`), never `@latest` or a bare name: a hijacked release would run with the developer's credentials.
- One formatter and one linter per language. Turn off lint style rules the formatter owns.
- Baseline existing violations so the tooling PR is green and the gate only blocks new ones.
- Git hooks stay fast. Typecheck, build, and tests belong in CI and the agent Stop hook.
- In a monorepo, audit per package and propose shared root config.
