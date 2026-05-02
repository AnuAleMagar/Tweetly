import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		testTimeout: 15_000,
		globals: true,
		environment: "node",
		include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
		setupFiles: ["./tests/setup.ts"],
		/** One mocked `db` module instance per test file — requires process isolation (default in Vitest 3). */
		pool: "forks",
		isolate: true,
		coverage: {
			provider: "v8",
			reporter: ["text", "json", "html"],
			include: ["src/services/**/*.ts"],
			exclude: ["src/**/*.test.ts"],
		},
	},
});
