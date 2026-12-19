#!/usr/bin/env bash
# Inventory a repo's stacks and tooling for elite-tooling. Read-only.
#
# Usage: inventory.sh [repo-root]   (default: git root of the current directory)
# Prints one section per audit area. "-" means nothing found.

set -uo pipefail
root="${1:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
cd "$root" || exit 1

# Tracked and untracked files, skipping ignored ones. Falls back to find.
if git rev-parse --git-dir >/dev/null 2>&1; then
  ALL="$(git ls-files --cached --others --exclude-standard)"
else
  ALL="$(find . -type f -not -path '*/node_modules/*' -not -path '*/.git/*' | sed 's|^\./||')"
fi

# shellcheck disable=SC2001
indent() { [[ -n "$1" ]] && sed 's/^/    /' <<<"$1" || echo "    -"; }
# match <path-regex>: matching paths (max 15)
match() { indent "$(grep -E "$1" <<<"$ALL" | head -15)"; }
# has <content-regex> <path-regex>: files whose contents match (max 10)
has() {
  indent "$(grep -E "$2" <<<"$ALL" | while read -r f; do grep -lE "$1" "$f" 2>/dev/null; done | head -10)"
}
count() { grep -cE "$1" <<<"$ALL"; }
section() { printf '\n## %s\n' "$1"; }
item() { printf '  %s\n' "$1"; }

WF='^\.github/workflows/[^/]+\.ya?ml$'
PKG='(^|/)package\.json$'

echo "# Tooling inventory: $root"
echo "Files scanned: $(wc -l <<<"$ALL" | tr -d ' ')"

section "Stacks"
item "package.json:";              match "$PKG"
item "tsconfig:";                  match '(^|/)tsconfig[^/]*\.json$'
item "Frameworks:";                match '(^|/)(astro|vite|next|nuxt|svelte|remix|react-router)\.config\.[cm]?[jt]s$'
item "Cloudflare (wrangler):";     match '(^|/)wrangler\.(toml|jsonc?)$'
item "Monorepo:";                  match '(^|/)(pnpm-workspace\.yaml|turbo\.json|nx\.json|lerna\.json)$'
item "TS/JS sources (count):";     echo "    $(count '\.([cm]?[jt]sx?|astro|svelte|vue)$')"
item "Other languages (py/go/rs/kt/swift count):"; echo "    $(count '\.(py|go|rs|kt|kts|java|swift)$')"

section "Toolchain"
item "Version pins:"; match '(^|/)(\.nvmrc|\.node-version|\.tool-versions|mise\.toml|\.mise\.toml|mise\.lock|\.volta|\.python-version)$'
item "packageManager / engines:"; has '"packageManager"|"engines"' "$PKG"
item "Root package.json scripts:"
if [[ -f package.json ]]; then
  indent "$(awk '/"scripts" *: *\{/{f=1;next} f&&/^ *\}/{exit} f' package.json | sed 's/^ *//' | head -30)"
else echo "    -"; fi

section "Supply chain"
item "Lockfiles and config:"; match '(^|/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|npm-shrinkwrap\.json|\.npmrc|\.yarnrc\.yml|bunfig\.toml)$'
item "Release-age / install-script / trust settings:"
has 'minimumReleaseAge|min-release-age|npmMinimalAgeGate|onlyBuiltDependencies|allowBuilds|strictDepBuilds|ignore-scripts|enableScripts|trustPolicy|blockExoticSubdeps|save-exact|trustedDependencies' '(pnpm-workspace\.yaml|\.npmrc|\.yarnrc\.yml|bunfig\.toml|package\.json)$'
item "Dependency bots:"; match '(^|/)(renovate\.json5?|\.renovaterc(\.json)?|\.github/renovate\.json5?|\.github/dependabot\.ya?ml)$'
item "Bot cooldown / release age:"; has 'minimumReleaseAge|cooldown|stabilityDays' '(renovate\.json5?|\.renovaterc(\.json)?|dependabot\.ya?ml)$'

section "Lint"
match '(^|/)(\.eslintrc[^/]*|eslint\.config\.[cm]?[jt]s|\.oxlintrc\.json|oxlint\.config\.[cm]?[jt]s|biome\.jsonc?|\.stylelintrc[^/]*|stylelint\.config\.[^/]+)$'
item "Lint deps:"; has '"(eslint|oxlint|oxlint-tsgolint|@biomejs/biome|typescript-eslint)"' "$PKG"

section "Format"
match '(^|/)(\.prettierrc[^/]*|prettier\.config\.[cm]?[jt]s|\.oxfmtrc\.jsonc?|dprint\.jsonc?|\.editorconfig)$'
item "Format deps:"; has '"(prettier|oxfmt|dprint)"' "$PKG"

section "Types"
item "Strict flags in tsconfig:"; has '"strict"|tsconfigs/strict|noUncheckedIndexedAccess|exactOptionalPropertyTypes|noImplicitOverride' '(^|/)tsconfig[^/]*\.json$'
item "TypeScript version:"; indent "$(grep -E "$PKG" <<<"$ALL" | while read -r f; do grep -hoE '"typescript": *"[^"]+"' "$f" 2>/dev/null | sed "s|^|$f: |"; done | head -5)"
item "Typecheck scripts:"; has 'tsc( |")|astro check|vue-tsc|svelte-check' "$PKG"

section "Tests and coverage"
item "Test configs:"; match '(^|/)(jest\.config\.[^/]+|vitest\.(config|workspace)\.[^/]+|playwright\.config\.[^/]+|cypress\.config\.[^/]+|stryker\.conf[^/]*|stryker\.config\.[^/]+|\.mocharc[^/]*)$'
item "Test files (count):"; echo "    $(count '\.(test|spec)\.[cm]?[jt]sx?$')"
item "Coverage, mutation, property tooling:"; has '@vitest/coverage|coverageThreshold|thresholds|@stryker-mutator|fast-check|codecov|c8|nyc' "($PKG|vitest\.config\.[^/]+|jest\.config\.[^/]+|$WF)"

section "Dead code"
match '(^|/)(knip\.jsonc?|\.knip\.jsonc?|knip\.config\.[cm]?[jt]s)$'
item "Dead-code deps:"; has '"(knip|ts-prune|depcheck|unimported)"' "$PKG"

section "Git hooks"
match '(^|/)(\.husky/[^/]+|lefthook\.ya?ml|\.lefthook\.ya?ml|\.pre-commit-config\.yaml|\.lintstagedrc[^/]*|lint-staged\.config\.[^/]+|\.githooks/[^/]+|simple-git-hooks\.[^/]+)$'
item "core.hooksPath:"; echo "    $(git config --get core.hooksPath 2>/dev/null || echo -)"
hooks_dir="$(git rev-parse --path-format=absolute --git-path hooks 2>/dev/null)"
item "Installed hooks:"
indent "$( [[ -n "$hooks_dir" && -d "$hooks_dir" ]] && for h in "$hooks_dir"/*; do [[ -f "$h" && "$h" != *.sample ]] && basename "$h"; done)"

section "Agent hooks and instructions"
match '(^|/)(\.claude/settings(\.local)?\.json|\.claude/hooks/[^/]+|\.codex/[^/]+|\.cursor/hooks\.json|\.cursor/rules/[^/]+|\.github/hooks/[^/]+|\.github/copilot-instructions\.md|AGENTS\.md|CLAUDE\.md|GEMINI\.md)$'
item "Project skills:"; match '(^|/)\.(claude|agents|codex|cursor|github)/skills/[^/]+/SKILL\.md$'
item "Claude hook events:"; has '"(PreToolUse|PostToolUse|Stop|SessionStart|UserPromptSubmit)"' '(^|/)\.claude/settings\.json$'

section "Commits and releases"
match '(^|/)(commitlint\.config\.[^/]+|\.commitlintrc[^/]*|cog\.toml|cliff\.toml|release-please-config\.json|\.releaserc[^/]*|release\.config\.[^/]+|\.changeset/config\.json|CHANGELOG\.md)$'
if git rev-parse --git-dir >/dev/null 2>&1; then
  subjects="$(git log -50 --format=%s 2>/dev/null)"
  total=$(grep -c . <<<"$subjects")
  cc=$(grep -cE '^(feat|fix|chore|docs|refactor|perf|test|build|ci|style|revert)(\([^)]+\))?!?: ' <<<"$subjects")
  item "Conventional subjects in last $total commits: $cc"
fi

section "CI"
match '(^|/)(\.github/workflows/[^/]+\.ya?ml|\.github/actions/[^/]+/action\.ya?ml|\.gitlab-ci\.yml|bitbucket-pipelines\.yml|\.circleci/config\.yml|azure-pipelines\.yml|Jenkinsfile)$'
item "Actions not pinned to a SHA:"
indent "$(grep -E '^\.github/(workflows/[^/]+|actions/.+/action)\.ya?ml$' <<<"$ALL" | while read -r f; do grep -nE 'uses: *[^ ]+@' "$f" 2>/dev/null | grep -vE '@[0-9a-f]{40}' | grep -v 'uses: *\./' | sed "s|^|$f:|"; done | head -15)"
item "Workflows without a top-level permissions block:"
indent "$(grep -E "$WF" <<<"$ALL" | while read -r f; do grep -qE '^permissions:' "$f" || echo "$f"; done)"
item "Jobs missing timeout-minutes (workflows):"
indent "$(grep -E "$WF" <<<"$ALL" | while read -r f; do grep -q 'timeout-minutes' "$f" || echo "$f"; done)"
item "pull_request_target / workflow_run triggers:"; has 'pull_request_target|workflow_run' "$WF"
item "Setup actions mise would replace:"; has 'uses: *(actions/setup-(node|python|go|java)|pnpm/action-setup|oven-sh/setup-bun)' "$WF"
item "Security config:"; match '(^|/)(trivy\.ya?ml|\.trivyignore|zizmor\.ya?ml|\.github/zizmor\.ya?ml|\.gitleaks\.toml|osv-scanner\.toml|sgconfig\.ya?ml)$'
item "Scanners and workflow linters in CI or hooks:"; has 'zizmor|actionlint|harden-runner|gitleaks|trufflehog|dependency-review|trivy|osv-scanner|codeql|ast-grep' "($WF|\.pre-commit-config\.yaml|lefthook\.ya?ml)"
