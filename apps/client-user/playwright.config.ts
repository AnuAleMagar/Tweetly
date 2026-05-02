import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	testDir: "./tests/e2e",
	timeout: 60000,
	globalSetup: "./tests/e2e/global-setup.ts",
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	// Shared API + seeded DB: multiple workers contend on the same users/posts → default single worker.
	// Scale with PW_WORKERS after partitioning data or use seededUserKeyForParallelIndex in helpers.
	workers: process.env.PW_WORKERS !== undefined ? Number(process.env.PW_WORKERS) : 1,
	reporter: "html",
	use: {
		baseURL: "http://localhost:3000",
		trace: "on-first-retry",
	},
	projects: [
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
		},
	],
	webServer: {
		command: "pnpm run dev",
		url: "http://localhost:3000",
		reuseExistingServer: true,
		timeout: 60000,
	},
});
