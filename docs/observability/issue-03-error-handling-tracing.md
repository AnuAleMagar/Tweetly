# OBS-003 — Error handling, gRPC status mapping, tracing, and structured logs

| Field | Value |
|--------|--------|
| **ID** | OBS-003 |
| **Status** | Remediated |
| **Scope** | Chirp API gRPC server (`apps/api`) |
| **Last updated** | 2026-05-02 |

## Goals (from assessment)

- Catalogue how handlers treated failures **before** remediation.
- Introduce a **unified error model** aligned with **gRPC status codes** for thrown errors.
- Add **request-level trace IDs** (generate or accept), propagate through the **service layer** via `AsyncLocalStorage`, attach to **structured logs**, and return to clients via **trailers / error metadata**.
- Preserve existing **protobuf response shapes** for successful and in-body error patterns (`success`, `error` fields).

---

## Handler audit — strategies before this work

| Handler | Pattern | Notes |
|---------|---------|--------|
| **Auth** | `register` / `login`: try/catch → `success: false` + message | RPC completes with OK; business failure in body. |
| **Auth** | `getCurrentUser`: catch → **throw** plain `Error` | Surfaced as gRPC error (previously generic INTERNAL path). |
| **Auth** | `validateSession`: catch → `{ valid: false }` | Contract for soft auth failure. |
| **Posts** | Mutations: try/catch → `success: false` | OK + body. |
| **Posts** | `getPost`, `getPosts`, `getUserPosts`: **no** handler try/catch | Service throws → gRPC error (often generic). |
| **Comments** | Mutations: `success: false`; reads throw through | Mixed. |
| **Likes** | Toggle: `success: false`; status getters **swallow** → default boolean | Hides failures from clients. |
| **Follows** | Toggle: `success: false`; counts / status **swallow** → `0` / `false` | Same observability gap. |
| **Bookmarks** | Toggle: `success: false`; list **swallow** → `{ posts: [] }` | Critical ambiguity vs empty list. |
| **Feed** | `getHomeFeed`: **no** try/catch around `validateSessionToken` | Invalid session → throw (hard failure). |
| **Feed** | `getExploreFeed`: invalid token ignored | Anonymous read. |
| **Users** | `getUser`: invalid token ignored | Anonymous read. |
| **Users** | `updateProfile`: try/catch → `success: false` | OK + body. |
| **Search** | No try/catch | Throws propagate. |
| **Notifications** | List / unread: **empty catch** → empty list / zero count | Same class of issue as bookmarks. |
| **Notifications** | Mutations: `success: false` | OK + body. |
| **Admin** | List/detail: **no** try/catch | Throws propagate; mutations use `success: false`. |

**Anti-pattern summary:** Inconsistent mix of (a) in-body `success`/`error`, (b) thrown errors with no stable code mapping, and (c) **silent catch** returning empty data — the last breaks debuggability and client semantics.

This remediation **does not** rewrite every silent catch (would change observable contracts). It adds **tracing + logging + RpcError mapping for thrown errors** at the server boundary, and replaces auth middleware throws with **`AppError`** carrying explicit gRPC codes.

---

## What was implemented

### 1. Application errors (`errors/app-error.ts`)

`AppError` carries a **gRPC status name** (`UNAUTHENTICATED`, `PERMISSION_DENIED`, `NOT_FOUND`, …) matching `@protobuf-ts/grpc-backend` / `grpc-js` enums.

`middleware/auth.ts` now throws `AppError` for invalid sessions and missing/forbidden admin roles.

### 2. Mapping unknown errors (`errors/to-rpc-error.ts`)

`toRpcError(error, traceId)`:

- Passes through **`RpcError`** (adds trace metadata).
- Maps **`AppError`** → `RpcError` with the declared code.
- Applies **heuristic** mapping for legacy `Error.message` strings from services (e.g. `*not found*` → `NOT_FOUND`) so existing throw sites improve without a giant refactor.
- Unknown failures → **`INTERNAL`** with a **sanitised** public message (details stay server-side in logs).

Every `RpcError` includes metadata key **`x-trace-id`** on error responses.

### 3. Request tracing & logs (`observability/`)

- **`trace-context.ts`** — `AsyncLocalStorage` store; **`getRequestTraceContext()`** for any code running under a gRPC call (services may import this for future logs).
- **`logger.ts`** — JSON lines to stdout: `level`, `ts`, `traceId`, `grpcMethod`, plus event fields. **`LOG_LEVEL`** env (`debug` \| `info` \| `warn` \| `error`, default `info`).

### 4. gRPC wrapper (`grpc/wrap-grpc-service.ts`)

Registered **only from `grpc/server.ts`** (unit tests still invoke raw handlers without context):

- Reads incoming metadata **`x-trace-id`** or generates **UUID**.
- Sets **`context.trailers["x-trace-id"]`** on success so clients read it from **trailing metadata**.
- Logs **`grpc.request`**, **`grpc.response`** (with `durationMs`), **`grpc.error`** (with `rpcCode`).
- Wraps handler execution in **`runWithRequestTrace`**.
- Converts thrown errors to **`RpcError`** via `toRpcError`.

---

## Client usage

- **Outbound (optional):** send metadata `x-trace-id` so distributed traces correlate.
- **Inbound:** on unary success or error, read **trailing / status metadata** key **`x-trace-id`** (`UnaryCall.trailers` in `@protobuf-ts/grpc-transport`).

Existing protobuf **message fields are unchanged**; trace ID is additive metadata only.

---

## Files touched (reference)

| Area | Path |
|------|------|
| Errors | `apps/api/src/errors/app-error.ts`, `apps/api/src/errors/to-rpc-error.ts` |
| Observability | `apps/api/src/observability/trace-context.ts`, `apps/api/src/observability/logger.ts` |
| gRPC wiring | `apps/api/src/grpc/wrap-grpc-service.ts`, `apps/api/src/grpc/server.ts` |
| Auth | `apps/api/src/middleware/auth.ts` |

---

## Follow-ups (not required by assessment)

- Replace remaining **silent catches** (likes/follows/bookmarks/notifications empty fallbacks) with explicit responses or metrics — **breaking** for clients unless versioned.
- Thread trace into Drizzle / DB pool labels for full query correlation.
- Pass `x-trace-id` from TanStack server functions via `GrpcTransport` `meta` for end-to-end tracing.
