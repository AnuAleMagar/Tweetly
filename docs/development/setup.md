# Developer setup

## Prerequisites

- **Node.js** 20+ (CI uses 22; match `.github/workflows/ci.yml` when debugging CI-only issues).
- **pnpm** 9 (`corepack enable && corepack prepare pnpm@9.15.0 --activate`, or install via your toolchain).

## Install

```bash
pnpm install
```

`prepare` registers a **pre-commit** hook (`lint-staged` → Biome on staged `*.{ts,tsx,js,jsx,cjs,mjs,json}`). Disable with `git commit --no-verify` only when intentional.

## Common commands

| Goal | Command |
|------|---------|
| Run API + both clients | `pnpm dev` |
| Single app | `pnpm dev:api`, `pnpm dev:user`, `pnpm dev:admin` |
| Full validation (matches CI on `main`) | `pnpm ci` |
| Lint / format (workspace sources) | `pnpm lint`, `pnpm lint:fix`, `pnpm format` |
| Types / tests / builds via Turbo | `pnpm typecheck`, `pnpm test`, `pnpm build` |

## CI behavior (PRs)

GitHub Actions runs Biome, then `turbo run typecheck test build --continue=never` with `--filter=...[base...head]` so only **changed packages and dependents** run. Fresh clones rely on Turbo’s `^build` chain so `@chirp/proto` codegen runs before typecheck/tests.

## PR checklist

Run `pnpm ci` before pushing. For a local approximation of the PR Turbo scope: fetch `main`, then  
`pnpm exec turbo run typecheck test build --continue=never --filter=...[origin/main...HEAD]`.

## Database (API)

From repo root: `pnpm db:migrate` and `pnpm db:seed` when you need a real SQLite file; Vitest uses isolated in-memory DBs.
