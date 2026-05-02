# TEST-004 — API unit tests & client E2E audit

| Field | Value |
|--------|--------|
| **ID** | TEST-004 |
| **Status** | Audit complete; isolation hardening applied |
| **Last updated** | 2026-05-02 |

## API unit tests (`apps/api`)

### Coverage map

| Area | Test files | Notes |
|------|------------|--------|
| Auth service | `auth.service.test.ts` | Register, login, bans, migration path |
| Posts service | `posts.service.test.ts` | CRUD, pagination, counts |
| Comments service | `comments.service.test.ts` | Threading, delete rules |
| Likes service | `likes.service.test.ts` | Post/comment likes |
| Follows service | `follows.service.test.ts` | Follow graph + counts |
| Post aggregates | `post-counts-batch.test.ts` | PERF-002 batching + correctness |
| Credential security | `credential-storage.security.test.ts` | SEC-001 hashing |
| gRPC handlers | `grpc/handlers/__tests__/*.test.ts` | Auth, posts, comments, likes, admin — **mocked** services / `validateSessionToken` |

### Services / layers without dedicated **service** unit suites

These are partially covered indirectly via handlers or not at all at unit level:

- `admin.service.ts`
- `bookmarks.service.ts`
- `feed.service.ts`
- `notifications.service.ts`
- `search.service.ts`
- `users.service.ts`
- `mentions.service.ts` (if exercised only via post flows)

**Gap:** Handler tests assert RPC wiring and mocks, not real DB integration for those domains.

### Typical untested error paths (API)

- Many handlers return `success: false` + string instead of throwing — **no assertion** that gRPC `RpcError` / status mapping occurs for those paths.
- Silent `catch` handlers (bookmarks list, notifications list, likes/follows “status” reads) — **empty fallback** behavior is rarely asserted.

### Test isolation (`apps/api`)

- `tests/setup.ts` **`vi.mock("../src/db")`** builds a single **in-memory LibSQL** database per **Vitest test file process**.
- Vitest **default `pool: 'forks'`** runs each test file in its own Node child process, so **mocked modules are not shared across files** (avoiding cross-file DB contamination).
- **`isolate: true`** and **`pool: 'forks'`** are now **explicit** in `vitest.config.ts` so future config changes do not accidentally switch to `threads` and share state.
- **`beforeEach`** truncates tables via **typed Drizzle `db.delete(...)`** (FK-safe order) instead of raw `client.execute` casts — same semantics, clearer typing.

**Do not** run API Vitest from the monorepo root without `apps/api` config — see credential security test header.

---

## Client E2E (`apps/client-user`, `apps/client-admin`)

### Structure

- Playwright specs under `tests/e2e/**/*.spec.ts`
- **`global-setup.ts`** warms Vite compilation before workers hit the dev server (reduces cold-timeout flakes)
- **`fixtures/test-helpers.ts`** — seeded credentials (`TEST_USERS`, `ADMIN_USERS`), `loginAs`, `waitForHydration`, Nitro/Vite error-overlay mitigation via `addInitScript`

### Isolation risks

- All E2E suites assume a **running API** and usually a **shared `chirp.db`** seed — parallel browsers can **interleave mutations** on the same users/posts/notifications.
- Specs sometimes document intentional user pairing (e.g. charlie→diana) to avoid collisions — pattern is **manual**, not systematic.

### Mitigations applied

1. **Playwright `workers` default `1`** for both clients (`PW_WORKERS` env to scale deliberately).
2. **Helper `seededUserKeyForParallelIndex`** (user app) and **`seededAdminKeyForParallelIndex`** (admin app) so raising `PW_WORKERS` can be paired with distinct seeded accounts.

### Patterns / helper smells

- **Duplicated** “hide vite-error-overlay” `addInitScript` blocks between user and admin helpers — acceptable duplication for now; could share a tiny shared package later.
- **`waitForHydration` + `networkidle`** can be slow/flaky on noisy SPAs — existing trade-off documented here only.

### Typical untested E2E paths

- Deep negative paths for every form validation message
- Full matrix of gRPC failure modes (most flows assume happy path against dev API)

---

## Related commands

```bash
pnpm --dir apps/api exec vitest run
PW_WORKERS=4 pnpm --dir apps/client-user exec playwright test   # only after partitioning data / using rotation helpers
```
