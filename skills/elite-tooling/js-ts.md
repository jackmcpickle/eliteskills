# JS/TS Offers

Versions move fast. Check each one with `npm view <pkg> version` before pinning or quoting it.

## Contents

- Default offers
- Lint: oxlint
- Format: oxfmt or Biome
- Types: tsc
- Tests: Vitest
- Dead code: knip
- Package manager hardening

## Default Offers

| Area      | Offer                                                                        | Replaces                        | Fallback                                                           |
| --------- | ---------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------ |
| Lint      | `oxlint` with type-aware rules (`oxlint-tsgolint`)                           | ESLint, typescript-eslint       | Biome (lint + format in one tool, fewer type-aware rules)          |
| Format    | `oxfmt` (beta, Prettier-compatible output)                                   | Prettier                        | Biome formatter (stable)                                           |
| Types     | `tsc --noEmit` on the latest TypeScript                                      | Loose tsconfig, no CI typecheck | Stay on the previous major while a tool needs the old compiler API |
| Tests     | Vitest with `@vitest/coverage-v8`                                            | Jest, Mocha                     | Keep `node --test` or `bun test` if already fast and in use        |
| Dead code | `knip`                                                                       | `ts-prune`, manual checks       | -                                                                  |
| Toolchain | `mise.toml` pins `node` and `pnpm`; see [cross-cutting.md](cross-cutting.md) | `.nvmrc`, nvm, Volta, Corepack  | -                                                                  |

Astro: `astro check` is the typecheck (it runs tsc plus `.astro` files). Cloudflare Workers: check `wrangler types` output is committed and current (type generation check in **elite-deploy**).

## Lint: oxlint

Migrate: `npx @oxlint/migrate@<x.y.z> eslint.config.js --type-aware` writes `.oxlintrc.json`. Legacy `.eslintrc*` goes through `npx @eslint/migrate-config@<x.y.z>` first. For ESLint plugins oxlint lacks, drop them, or keep ESLint for only those rules with `eslint-plugin-oxlint` turning off the overlap.

```json
{
    "$schema": "./node_modules/oxlint/configuration_schema.json",
    "categories": {
        "correctness": "error",
        "suspicious": "error",
        "perf": "error",
        "pedantic": "warn"
    },
    "options": { "typeAware": true },
    "ignorePatterns": ["dist", "coverage", "**/*.gen.ts"]
}
```

- Leave `nursery` and `restriction` off; pick single rules from them.
- **Baseline:** oxlint has no baseline file, and downgrading a rule to `warn` lets new violations through everywhere. Keep every rule at `error`, and in the tooling PR add one `overrides` entry per rule that turns it off only in files that already break it (list them from `oxlint --format json`). New and clean files are gated at once; each fix PR removes files from one override; the gate PR deletes the empty overrides.

```json
"overrides": [
  { "files": ["src/legacy/a.ts", "src/legacy/b.ts"], "rules": { "typescript/no-explicit-any": "off" } }
]
```

- Autofix: `oxlint --fix`. `--fix-suggestions` for riskier fixes, in their own PR.
- CI: `oxlint --format github` for inline annotations.
- Repo conventions (import boundaries, banned calls): ast-grep, see [ast-grep.md](ast-grep.md).

## Format: oxfmt or Biome

oxfmt: `pnpm add -D oxfmt && pnpm oxfmt --migrate=prettier`, then `pnpm oxfmt` in the rewrite PR. Config in `.oxfmtrc.json`.

- Keep Prettier's `printWidth` from the migration so the rewrite PR stays small.
- Prettier plugins don't load. Tailwind class sorting and import sorting are built in.
- Scripts: `"fmt": "oxfmt"`, `"fmt:check": "oxfmt --check"`.
- It is beta: say so in the offer and give Biome as the stable fallback.

## Types: tsc

- Typecheck is always `tsc --noEmit` (or `tsc -b` for project references). Bundlers strip types without checking them.
- Upgrade one major at a time. Fix options the next major removes (`baseUrl`, `moduleResolution: node`, `target: es5`, `esModuleInterop: false`) in the upgrade PR, before adding flags.
- Add strict flags one at a time after `strict`: `noUncheckedIndexedAccess`, then `exactOptionalPropertyTypes`, then the rest. Per flag: a tooling PR adds `tsconfig.next.json` (extends `tsconfig.json`, turns the flag on) and a non-blocking CI job `tsc -p tsconfig.next.json --noEmit`; source-only fix PRs follow; a gate PR moves the flag into `tsconfig.json` and deletes the extra job.

```json
{
    "compilerOptions": {
        "strict": true,
        "noUncheckedIndexedAccess": true,
        "exactOptionalPropertyTypes": true,
        "noImplicitOverride": true,
        "noFallthroughCasesInSwitch": true,
        "verbatimModuleSyntax": true,
        "isolatedModules": true,
        "erasableSyntaxOnly": true,
        "noUnusedLocals": true,
        "noUnusedParameters": true
    }
}
```

## Tests: Vitest

- From Jest: `npx codemod@<x.y.z> jest/vitest`, then by hand: `setupFilesAfterEnv` → `test.setupFiles`, `moduleNameMapper` → `resolve.alias`, `@testing-library/jest-dom/vitest`. The migration PR changes only imports and API names.
- Coverage: `vitest run --coverage` with `provider: "v8"`, reporters `text` and `lcov`. First PR reports only; the threshold or ratchet comes later.
- Cloudflare Workers: `@cloudflare/vitest-pool-workers` runs tests in workerd with real bindings.
- Mutation testing (Stryker) and property-based testing (fast-check): **elite-testing**.

## Dead Code: knip

`npx knip@<x.y.z>` reports unused files, exports, dependencies, and binaries. Tooling PR adds `knip.json` with the repo's entry points and runs it in CI report-only; fix PRs delete by category (files, then dependencies, then exports); gate PR makes it required.

## Package Manager Hardening

Release-age units differ: npm uses days, pnpm and Yarn minutes, Bun seconds.

**pnpm.** Settings go in `pnpm-workspace.yaml`; recent pnpm ignores a `pnpm` block in `package.json`, so move it.

```yaml
minimumReleaseAge: 10080 # 7 days
minimumReleaseAgeExclude: ['@your-scope/*']
trustPolicy: no-downgrade
blockExoticSubdeps: true
strictDepBuilds: true
allowBuilds:
    esbuild: true
    workerd: true
```

Check each key against the installed pnpm's docs; older versions use `onlyBuiltDependencies` instead of `allowBuilds`. Pin pnpm in `mise.toml` and keep `packageManager` in `package.json` on the same version. CI: `pnpm install --frozen-lockfile`.

**npm.** `.npmrc`: `min-release-age=7`, `save-exact=true`. Allow install scripts per package rather than globally. CI: `npm ci`. Publish with trusted publishing or `--provenance`.

**Bun.** `bunfig.toml`: `[install] minimumReleaseAge = 604800`. Scripts run only for `trustedDependencies`. CI: `bun install --frozen-lockfile`.

**Yarn 4.** `.yarnrc.yml`: `npmMinimalAgeGate: 10080`, `enableScripts: false`, `defaultSemverRangePrefix: ""`. CI: `yarn install --immutable`.

**Renovate.** Set `minimumReleaseAge: "7 days"` in an npm `packageRule` (presets like `config:best-practices` set their own, which overrides a root value). Enable the `mise` manager so tool pins get the same delay.

**Dependabot.** Set the cooldown explicitly:

```yaml
cooldown:
    {
        default-days: 7,
        semver-major-days: 30,
        semver-minor-days: 7,
        semver-patch-days: 3,
    }
```
