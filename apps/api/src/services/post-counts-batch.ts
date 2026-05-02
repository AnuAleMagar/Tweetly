import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "../db";

const { likes, comments } = schema;

export type PostCounts = {
	likeCount: number;
	commentCount: number;
	isLiked: boolean;
};

function emptyCounts(): PostCounts {
	return { likeCount: 0, commentCount: 0, isLiked: false };
}

/**
 * Namespace object so Vitest can `vi.spyOn(postCountsBatch, "getPostCountsForPostIds")` and intercept
 * calls from {@link postCountsBatch.attachPostCountsToPosts} (same-file named exports are not spyable).
 */
export const postCountsBatch = {
	/**
	 * Loads like counts, comment counts, and optional viewer `isLiked` for many posts in **3 queries**
	 * (instead of 2–3 queries per post — the classic N+1 anti-pattern).
	 */
	async getPostCountsForPostIds(
		postIds: string[],
		viewerUserId?: string,
	): Promise<Map<string, PostCounts>> {
		const uniqueIds = [...new Set(postIds.filter(Boolean))];
		const map = new Map<string, PostCounts>();
		for (const id of uniqueIds) {
			map.set(id, emptyCounts());
		}
		if (uniqueIds.length === 0) {
			return map;
		}

		const likeAggregates = await db
			.select({
				postId: likes.postId,
				count: sql<number>`cast(count(*) as integer)`,
			})
			.from(likes)
			.where(inArray(likes.postId, uniqueIds))
			.groupBy(likes.postId);

		const commentAggregates = await db
			.select({
				postId: comments.postId,
				count: sql<number>`cast(count(*) as integer)`,
			})
			.from(comments)
			.where(inArray(comments.postId, uniqueIds))
			.groupBy(comments.postId);

		for (const row of likeAggregates) {
			if (row.postId == null) continue;
			const entry = map.get(row.postId);
			if (entry) entry.likeCount = Number(row.count);
		}
		for (const row of commentAggregates) {
			if (row.postId == null) continue;
			const entry = map.get(row.postId);
			if (entry) entry.commentCount = Number(row.count);
		}

		if (viewerUserId) {
			const likedRows = await db
				.select({ postId: likes.postId })
				.from(likes)
				.where(and(eq(likes.userId, viewerUserId), inArray(likes.postId, uniqueIds)));
			for (const row of likedRows) {
				if (row.postId == null) continue;
				const entry = map.get(row.postId);
				if (entry) entry.isLiked = true;
			}
		}

		return map;
	},

	/**
	 * Enriches post rows with `likeCount`, `commentCount`, and `isLiked` using a bounded number of SQL
	 * round-trips regardless of list length.
	 */
	async attachPostCountsToPosts<T extends { id: string }>(
		posts: readonly T[],
		viewerUserId?: string,
	): Promise<Array<T & PostCounts>> {
		if (posts.length === 0) return [];
		const counts = await postCountsBatch.getPostCountsForPostIds(
			posts.map((p) => p.id),
			viewerUserId,
		);
		return posts.map((p) => ({
			...p,
			...(counts.get(p.id) ?? emptyCounts()),
		}));
	},
};

export const getPostCountsForPostIds =
	postCountsBatch.getPostCountsForPostIds.bind(postCountsBatch);
export const attachPostCountsToPosts =
	postCountsBatch.attachPostCountsToPosts.bind(postCountsBatch);
