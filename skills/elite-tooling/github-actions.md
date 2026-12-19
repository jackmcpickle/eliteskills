# GitHub Actions and Workflows

Review every file in `.github/workflows/` and `.github/actions/`, plus `.github/dependabot.yml` or `renovate.json`. The inventory script lists unpinned actions, workflows without `permissions:`, and setup actions mise replaces.

## Review Checklist

| Check                   | Good                                                                                                          | Tool                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Action pinning          | Every `uses:` is a 40-character SHA with a `# vX.Y.Z` comment, including inside composite actions             | `pinact run`, zizmor `unpinned-uses`    |
| Pin updates             | Dependabot `github-actions` ecosystem or Renovate `helpers:pinGitHubActionDigests`, with a cooldown           | -                                       |
| Permissions             | `permissions: {}` or `contents: read` at the top; each job asks only for what it needs                        | zizmor `excessive-permissions`          |
| Checkout credentials    | `persist-credentials: false` unless the job pushes                                                            | zizmor `artipacked`                     |
| Dangerous triggers      | No `pull_request_target` or `workflow_run` that checks out or runs PR code                                    | zizmor `dangerous-triggers`             |
| Script injection        | No `${{ github.event.* }}` inside `run:`; pass it through `env:`                                              | zizmor `template-injection`, actionlint |
| Secrets                 | Passed per step, never to fork-triggered jobs; OIDC (`id-token: write`) for cloud access, not long-lived keys | zizmor `secrets-inherit`                |
| Syntax and shell        | Workflows parse; `run:` scripts pass shellcheck                                                               | actionlint                              |
| Toolchain               | `jdx/mise-action` installs from `mise.toml` + `mise.lock`                                                     | [cross-cutting.md](cross-cutting.md)    |
| Concurrency             | `concurrency:` with `cancel-in-progress: true` on PR workflows                                                | -                                       |
| Timeouts                | `timeout-minutes:` on every job                                                                               | -                                       |
| Caching                 | Keyed on lockfiles; no cache shared between PR and release jobs                                               | zizmor `cache-poisoning`                |
| Vulnerabilities         | Dependency, IaC, and secret scan on every PR and weekly, SARIF to code scanning                               | Trivy or OSV-Scanner                    |
| Dependency review       | `actions/dependency-review-action` blocks new vulnerable or disallowed-licence dependencies                   | -                                       |
| Release and deploy jobs | Separate workflow, protected environment, `step-security/harden-runner` egress policy                         | -                                       |
| Required checks         | Lint, typecheck, test, and security jobs are required in a ruleset                                            | `gh api repos/{owner}/{repo}/rulesets`  |

## SHA Pinning

A tag is a pointer anyone with push access can move; a commit SHA is not. When `tj-actions/changed-files` was compromised in March 2025, its tags were repointed to code that dumped CI secrets into logs, and every workflow pinned by tag ran it. SHA-pinned workflows did not.

Pin with `mise x -- pinact run`, which rewrites `@v5` to `@<sha> # v5.x.y`. Then turn on the repo or org policy requiring full-length SHA pins. Resolve SHAs fresh with `pinact`; never copy one from a reference doc.

## Vulnerability Scanning

Trivy scans lockfiles, IaC and Dockerfile misconfiguration, secrets, and licences, and writes SBOMs. OSV-Scanner is the lighter, dependency-only fallback.

```yaml
# trivy.yaml
scan:
    scanners: [vuln, misconfig, secret]
    skip-dirs: [node_modules, dist, coverage]
severity: [HIGH, CRITICAL]
exit-code: 1
vulnerability:
    ignore-unfixed: true
```

```yaml
name: security
on:
    pull_request:
    push:
        branches: [main]
    schedule:
        - cron: '0 19 * * 0'
permissions: {}
jobs:
    trivy:
        runs-on: ubuntu-latest
        timeout-minutes: 10
        permissions:
            contents: read
            security-events: write
        steps:
            - uses: actions/checkout@<sha> # vX
              with:
                  persist-credentials: false
            - uses: jdx/mise-action@<sha> # vX
            - run: mise x -- trivy fs --config trivy.yaml --format sarif --output trivy.sarif .
            - uses: github/codeql-action/upload-sarif@<sha> # vX
              if: always()
              with:
                  sarif_file: trivy.sarif
```

- Running Trivy from `mise.toml` keeps the binary in `mise.lock`. `aquasecurity/trivy-action` is the alternative; pin it by SHA like any other action.
- The scheduled run catches new CVEs in dependencies that haven't changed.
- Accepted findings go in `.trivyignore` with a comment and an expiry date, reviewed in the same PR.

## Workflow Linters

```yaml
workflow-lint:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    permissions:
        contents: read
        security-events: write
    steps:
        - uses: actions/checkout@<sha> # vX
          with:
              persist-credentials: false
        - uses: zizmorcore/zizmor-action@<sha> # vX
        - uses: jdx/mise-action@<sha> # vX
        - run: mise x -- actionlint
```

zizmor finds security problems; actionlint finds syntax and shell errors. Run both, locally too, on changes under `.github/`.

## PR Split

One PR each, in this order:

1. Pin all actions (mechanical; put the `pinact` command in the body)
2. Add `permissions:`, `persist-credentials: false`, `timeout-minutes:`, `concurrency:`
3. Add zizmor and actionlint in audit mode (not required)
4. Add the vulnerability scan
5. Fix findings, one audit rule per PR
6. Make the security jobs required checks
