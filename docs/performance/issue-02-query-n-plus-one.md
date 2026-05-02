# PERF-002 — N+1 SQL queries on post lists

| Field | Value |
|--------|--------|
| **ID** | PERF-002 |
| **Status** | Remediated |
| **Scope** | API services that return lists of posts with `likeCount`, `commentCount`, `isLiked` |
| **Last updated** | 2026-05-02 |
| **Automated checks** | `pnpm run test:perf-n1` → `apps/api/src/services/post-counts-batch.test.ts` |

## Executive summary

Several read paths loaded posts in **one or two SQL queries**, then ran **2–3 additional queries per post** to attach engagement metrics (likes, comments, viewer liked state). That is the classic **N+1 query anti-pattern**: total database round-trips grow linearly with page size and become a primary scalability bottleneck.

Remediation introduces a **single batching utility** (`post-counts-batch.ts`) that loads all aggregates for a list of post IDs in **three SQL statements** (like counts by post, comment counts by post, viewer’s likes in that set), then merges results in memory. **gRPC / JSON response shapes are unchanged.**

---

## What was wrong

### Anti-pattern

For each post row returned from a list query, the code called a helper equivalent to “get counts for this `postId`”, which executed:

1. `COUNT(*)` on likes for that post  
2. `COUNT(*)` on comments for that post  
3. Optional: “did this user like this post?”

Doing that inside `Promise.all(result.map(...))` still issues **O(N)** separate round-trips.

### Affected operations

| Operation | Service | Symptom |
|-----------|---------|--------|
| Home feed | `feed.service.ts` → `getHomeFeed` | Per-post count queries after the main join |
| Explore feed | `feed.service.ts` → `getExploreFeed` | Same |
| User profile timeline | `posts.service.ts` → `getUserPosts` | Same |
| Bookmarks list | `bookmarks.service.ts` → `getBookmarkedPosts` | Per bookmark: post fetch + counts + like check (even worse than feed) |
| Generic post list / search | `posts.service.ts` → `getPosts`, `search.service.ts` → `searchPosts` | Same per-post pattern |

The **user profile header** (`users.service.ts` → `getUser`) uses a small, fixed number of aggregate queries (follower/following/post counts). That is **not** N+1 relative to post list length; this document focuses on list endpoints called out in the assessment.

---

## SQL statement counts (illustrative: **10 posts**, authenticated viewer)

Counts are **SQL statements executed by the service layer** for the hot path (LibSQL / Drizzle). Exact tracing can vary slightly by driver; the important comparison is **linear in N vs constant batch overhead**.

### Home feed (`getHomeFeed`, limit 10)

| Phase | Before | After |
|--------|--------|--------|
| Load following ids | 1 | 1 |
| Load post rows (+ author join) | 1 | 1 |
| Per-post like count | 10 | — |
| Per-post comment count | 10 | — |
| Per-post viewer liked | 10 | — |
| **Batch** like counts (`GROUP BY post_id`) | — | 1 |
| **Batch** comment counts (`GROUP BY post_id`) | — | 1 |
| **Batch** viewer likes (`WHERE user_id = ? AND post_id IN (...)`) | — | 1 |
| **Total (typical)** | **32** | **5** |

### User profile posts (`getUserPosts`, 10 posts for that user)

| Phase | Before | After |
|--------|--------|--------|
| Resolve user by username | 1 | 1 |
| Load post rows (+ author join) | 1 | 1 |
| Per-post metrics (×10) | 30 | — |
| Batch metrics | — | 3 |
| **Total (viewer logged in)** | **32** | **5** |

### Bookmarks (`getBookmarkedPosts`, 10 rows)

| Phase | Before | After |
|--------|--------|--------|
| Load bookmark rows (ordered) | 1 | 1 |
| Per row: post + author | 10 | — |
| Per row: like count | 10 | — |
| Per row: comment count | 10 | — |
| Per row: viewer liked | 10 | — |
| Single post list query (`IN (post_ids)`) + join author | — | 1 |
| Batch metrics | — | 3 |
| **Total** | **41** | **5** |

---

## How it was solved

1. **`apps/api/src/services/post-counts-batch.ts`**  
   - `getPostCountsForPostIds(postIds, viewerUserId?)` — three grouped / filtered queries.  
   - `attachPostCountsToPosts(posts, viewerUserId?)` — merges counts into existing post DTOs, preserving order.  
   - Exported **`postCountsBatch`** object so tests can `vi.spyOn(postCountsBatch, "getPostCountsForPostIds")` (ESM-safe).

2. **Call sites** now load the post list once, then call `attachPostCountsToPosts` (or `getPostCountsForPostIds` for single-ID callers) instead of mapping per-post queries.

3. **Single-post reads** (`getPost`) still use the same batch helper with a one-element id list (same correctness, constant overhead).

---

## Reusable pattern (for contributors)

**Rule:** Whenever you return an **array of posts** (or nested posts) and need derived columns that depend on **child tables keyed by `post_id`**, do **not** loop queries in application code.

**Do:**

1. Finish the relational query that yields post ids (and static columns / author join).  
2. Call `attachPostCountsToPosts(rows, viewerUserId)` **once**, or add another batched helper alongside it for new metrics (e.g. bookmark flags) using the same `IN (post_ids)` + `GROUP BY` pattern.

**Automated checks:** `apps/api/src/services/post-counts-batch.test.ts` (correctness + “called once” for home feed, profile posts, bookmarks).

**Run from repo root:**

```bash
pnpm run test:perf-n1
```

---

## References

- [What is the N+1 selects problem?](https://stackoverflow.com/questions/97197/what-is-the-n1-selects-problem-in-orm-object-relational-mappers) (ORM / row-by-row query amplification)
