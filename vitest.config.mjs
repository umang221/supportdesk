import { defineConfig } from "vitest/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// Windows only: paths are case-insensitive, so a terminal opened at
// "d:\..." launches Vitest from a different path string than the canonical
// "D:\..." that Vite resolves `import "vitest"` to. Node then loads two
// copies of Vitest's runner module and describe() fails with "Cannot read
// properties of undefined (reading 'config')". Pointing `vitest` at the copy
// the CLI was launched from keeps a single instance. Skipped if that copy
// can't be located (e.g. an unusual launcher), leaving default resolution.
const launchedVitest = process.argv[1]
  ? path.join(path.dirname(process.argv[1]), "dist/index.js")
  : null;
const vitestAlias =
  launchedVitest && fs.existsSync(launchedVitest)
    ? [{ find: /^vitest$/, replacement: launchedVitest }]
    : [];

// Mirrors jsconfig.json's "@/*" -> "./*" path alias so tests can import
// server/lib modules exactly the way app code does, without a second set of
// relative-path imports to maintain.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    // Starts one in-memory MongoDB for the whole run (see the file's header).
    globalSetup: ["./tests/globalSetup.js"],
    setupFiles: ["./tests/setup.js"],
    // Integration tests share one real MongoDB (see tests/setup.js) rather
    // than mocking Mongoose — run them serially so they don't race each
    // other's writes/cleanup against the same test database.
    fileParallelism: false,
    hookTimeout: 20_000,
    testTimeout: 20_000,
  },
  resolve: {
    alias: [...vitestAlias, { find: "@", replacement: rootDir }],
  },
});
