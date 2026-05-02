import { createHash, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";

const BCRYPT_COST = 12;

/** Legacy verifier digest: SHA-256(password + "salt") — hex string, 64 chars. */
const LEGACY_SHA256_HEX = /^[a-f0-9]{64}$/i;

function digestLegacySha256(password: string): Buffer {
	return createHash("sha256").update(password + "salt").digest();
}

export function isLegacyPasswordHash(stored: string): boolean {
	return LEGACY_SHA256_HEX.test(stored);
}

/**
 * Hash password with bcrypt (per-hash salt embedded in the returned string).
 */
export async function hashPassword(password: string): Promise<string> {
	return bcrypt.hash(password, BCRYPT_COST);
}

/**
 * Verify against bcrypt or legacy SHA-256(password + "salt") hex.
 * Legacy path uses timing-safe comparison.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	if (isLegacyPasswordHash(stored)) {
		const expected = digestLegacySha256(password);
		let decoded: Buffer;
		try {
			decoded = Buffer.from(stored, "hex");
		} catch {
			return false;
		}
		if (decoded.length !== expected.length) {
			return false;
		}
		return timingSafeEqual(expected, decoded);
	}
	return bcrypt.compare(password, stored);
}

/**
 * Generate a simple ID
 */
export function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Convert Date to protobuf Timestamp
 */
export function toProtoTimestamp(date: Date): { seconds: bigint; nanos: number } {
	const ms = date.getTime();
	return {
		seconds: BigInt(Math.floor(ms / 1000)),
		nanos: (ms % 1000) * 1000000,
	};
}

/**
 * Convert protobuf Timestamp to Date
 */
export function fromProtoTimestamp(timestamp: { seconds: bigint; nanos: number }): Date {
	return new Date(Number(timestamp.seconds) * 1000 + timestamp.nanos / 1000000);
}
