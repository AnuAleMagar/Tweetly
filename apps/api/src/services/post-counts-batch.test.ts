import { describe, expect, it, vi } from "vitest";
import { createTestFollow, createTestPost, createTestUser } from "../../tests/helpers";
import { db, schema } from "../db";
import { getBookmarkedPosts } from "./bookmarks.service";
import { getHomeFeed } from "./feed.service";
import { postCountsBatch } from "./post-counts-batch";
import { getUserPosts } from "./posts.service";
import { generateId } from "./utils";

const { bookmarks } = schema;

describe("post-counts-batch", () => {
	it("returns correct likeCount, commentCount, and isLiked for multiple posts in one batch", async () => {
		const author = await createTestUser();
		const viewer = await createTestUser();
		const p1 = await createTestPost(author.id, "p1");
		const p2 = await createTestPost(author.id, "p2");

		await db.insert(schema.likes).values({
			id: generateId(),
			userId: author.id,
			postId: p1,
		});
		await db.insert(schema.likes).values({
			id: generateId(),
			userId: viewer.id,
			postId: p1,
		});
		await db.insert(schema.comments).values({
			id: generateId(),
			content: "c",
			postId: p1,
			authorId: viewer.id,
		});

		const map = await postCountsBatch.getPostCountsForPostIds([p1, p2], viewer.id);
		expect(map.get(p1)).toEqual({ likeCount: 2, commentCount: 1, isLiked: true });
		expect(map.get(p2)).toEqual({ likeCount: 0, commentCount: 0, isLiked: false });
	});

	it("attachPostCountsToPosts preserves row order", async () => {
		const author = await createTestUser();
		const rows = [
			{ id: await createTestPost(author.id, "a") },
			{ id: await createTestPost(author.id, "b") },
		];
		const enriched = await postCountsBatch.attachPostCountsToPosts(rows);
		expect(enriched.map((r) => r.id)).toEqual([rows[0].id, rows[1].id]);
	});
});

describe("PERF-002 — batched counts (no N+1 per post)", () => {
	it("getHomeFeed calls getPostCountsForPostIds once for N posts", async () => {
		const viewer = await createTestUser();
		const author = await createTestUser();
		await createTestFollow(viewer.id, author.id);

		for (let i = 0; i < 10; i++) {
			await createTestPost(author.id, `home batch ${i}`);
		}

		const spy = vi.spyOn(postCountsBatch, "getPostCountsForPostIds");
		const posts = await getHomeFeed(viewer.id, { limit: 10, offset: 0 });
		expect(posts.length).toBe(10);
		expect(spy).toHaveBeenCalledTimes(1);
		expect(spy.mock.calls[0][0]).toHaveLength(10);
		spy.mockRestore();
	});

	it("getUserPosts calls getPostCountsForPostIds once for N posts", async () => {
		const author = await createTestUser();
		const viewer = await createTestUser();
		for (let i = 0; i < 10; i++) {
			await createTestPost(author.id, `profile ${i}`);
		}

		const spy = vi.spyOn(postCountsBatch, "getPostCountsForPostIds");
		const posts = await getUserPosts(author.username, viewer.id);
		expect(posts.length).toBe(10);
		expect(spy).toHaveBeenCalledTimes(1);
		expect(spy.mock.calls[0][0]).toHaveLength(10);
		spy.mockRestore();
	});

	it("getBookmarkedPosts calls getPostCountsForPostIds once for N bookmarks", async () => {
		const user = await createTestUser();
		const author = await createTestUser();

		for (let i = 0; i < 10; i++) {
			const postId = await createTestPost(author.id, `bm ${i}`);
			await db.insert(bookmarks).values({
				id: generateId(),
				postId,
				userId: user.id,
			});
		}

		const spy = vi.spyOn(postCountsBatch, "getPostCountsForPostIds");
		const posts = await getBookmarkedPosts(user.id, user.id, 10, 0);
		expect(posts.length).toBe(10);
		expect(spy).toHaveBeenCalledTimes(1);
		expect(spy.mock.calls[0][0]).toHaveLength(10);
		spy.mockRestore();
	});
});
