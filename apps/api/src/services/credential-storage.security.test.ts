/**
 * SEC-001 — Password storage (see docs/security/credential-storage-vulnerability.md)
 *
 * Run from repo root: `pnpm run test:sec-credentials`
 * Or from `apps/api`: `pnpm exec vitest run src/services/credential-storage.security.test.ts`
 *
 * Do not run `vitest` from the monorepo root with only a file path — Vitest will not
 * load `apps/api/vitest.config.ts` / `tests/setup.ts`, so SQLite has no `users` table
 * and the registration integration test fails with SQLITE_ERROR.
 *
 * Expectations:
 * - New hashes use a strong, salted scheme (Argon2 or bcrypt), not bare SHA-256 hex.
 * - Each hash is unique for the same password (per-hash salt).
 * - Legacy SHA-256(password + "salt") hex remains verifiable until migrated on login.
 */

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "../db";
import { registerUser } from "./auth.service";
import { hashPassword, verifyPassword } from "./utils";

const { users } = schema;

/** Frozen vector: SHA-256("password123" + "salt") hex — the pre-fix storage format. */
const LEGACY_SHA256_PASSWORD123 = createHash("sha256")
	.update("password123salt")
	.digest("hex");

function isStrongPasswordHash(encoded: string): boolean {
	// Argon2 (PHC) or bcrypt modular crypt format — not fast unsalted SHA-256 hex.
	return (
		encoded.startsWith("$argon2id$") ||
		encoded.startsWith("$argon2i$") ||
		encoded.startsWith("$argon2d$") ||
		/^\$2[aby]\$\d{2}\$/.test(encoded)
	);
}

describe("SEC-001 credential storage — secure hashing requirements", () => {
	it("stores new passwords using a strong hash format (Argon2 or bcrypt), not naked SHA-256 hex", async () => {
		const encoded = await hashPassword("UniqueTestPassword!9z");
		expect(isStrongPasswordHash(encoded)).toBe(true);
	});

	it("produces different encodings for the same password on each call (per-hash salt)", async () => {
		const password = "SamePasswordTwice!8x";
		const a = await hashPassword(password);
		const b = await hashPassword(password);
		expect(a).not.toBe(b);
		expect(await verifyPassword(password, a)).toBe(true);
		expect(await verifyPassword(password, b)).toBe(true);
	});

	it("rejects wrong password against a newly generated hash", async () => {
		const encoded = await hashPassword("RightPasswordOnly#1");
		expect(await verifyPassword("WrongPassword", encoded)).toBe(false);
	});

	it("persists a strong hash on registration (integration)", async () => {
		const email = `sec-register-${Date.now()}@example.com`;
		const { userId } = await registerUser({
			email,
			username: `user${Date.now()}`,
			displayName: "SEC Register User",
			password: "RegistrationPassword!2q",
		});

		const row = await db.select().from(users).where(eq(users.id, userId)).get();
		expect(row).toBeDefined();
		expect(isStrongPasswordHash(row!.passwordHash)).toBe(true);
	});
});

describe("SEC-001 credential storage — legacy migration (backwards compatibility)", () => {
	it("still verifies passwords stored with the legacy SHA-256(password + fixed salt) scheme", async () => {
		// Seeded and historical rows use this digest until rehashed on login.
		expect(LEGACY_SHA256_PASSWORD123).toMatch(/^[a-f0-9]{64}$/);
		await expect(verifyPassword("password123", LEGACY_SHA256_PASSWORD123)).resolves.toBe(true);
		await expect(verifyPassword("wrong", LEGACY_SHA256_PASSWORD123)).resolves.toBe(false);
	});
});

describe("SEC-001 — vulnerability fingerprint (must not return after fix)", () => {
	it("new hashPassword output must not be a 64-char lowercase hex SHA-256 digest only", async () => {
		const encoded = await hashPassword("AnyPassword!7k");
		const looksLikeSha256HexOnly = /^[a-f0-9]{64}$/.test(encoded);
		expect(looksLikeSha256HexOnly).toBe(false);
	});
});
