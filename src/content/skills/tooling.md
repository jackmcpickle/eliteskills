---
title: Tooling
description: Audit a repo's lint, types, tests, hooks, supply chain, and GitHub Actions, then roll out upgrades as small tooling, fix, and gate PRs.
icon: Wrench
order: 13
released: true
isNew: true
highlights:
    - Read-only inventory script for stacks, configs, hooks, and CI
    - Scores every area Missing, Outdated, Weak, or Good with evidence
    - Offers current tools with stable fallbacks (oxlint, oxfmt, Vitest, knip, mise)
    - Agent hooks — format and lint on edit, typecheck and tests before stopping
    - Supply chain hardening — release-age delays, blocked install scripts, frozen lockfiles
    - GitHub Actions review — SHA pinning, permissions, zizmor, actionlint, Trivy
    - Custom repo rules and codemods with tested ast-grep rules
    - Tooling, fix, and gate always land in separate PRs, tracked across sessions
structure:
    - SKILL.md
    - ast-grep.md
    - cross-cutting.md
    - github-actions.md
    - js-ts.md
    - pr-plan.md
    - scripts/
    - scripts/inventory.sh
examples:
    - label: Audit this repo
      command: 'Audit our tooling and CI'
    - label: Migrate linter
      command: 'Move us from ESLint to oxlint'
    - label: Harden workflows
      command: 'Review our GitHub Actions'
    - label: Agent hooks
      command: 'Set up agent hooks'
bestPractices:
    - Measure before offering — failure counts size the fix PRs
    - Leave Good tools alone, even when something newer exists
    - Baseline existing violations so only new ones fail CI
    - Pin actions by SHA, resolved fresh with pinact
    - Keep git hooks fast; typecheck and tests belong in CI and the agent Stop hook
    - Never mix tooling, code fixes, and gates in one PR
---
