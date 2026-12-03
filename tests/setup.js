/**
 * Runs before each test file's modules load (vitest `setupFiles`). Points
 * every test at a dedicated, disposable database — never the dev database
 * in .env.local — so nothing here can touch real seeded data. The URI comes
 * from tests/globalSetup.js (an in-memory MongoDB started once per run, or a
 * validated localhost "_test" database via TEST_MONGODB_URI), so no locally
 * installed/running MongoDB is required.
 *
 * Cleanup is deliberately per-test-file (each integration test deletes
 * exactly the documents it created, in its own afterAll) rather than a
 * single global "drop the whole database" here — Vitest isolates test
 * files from each other, so a global drop could race a file that's still
 * running.
 */
import { inject } from "vitest";

const injectedMongoUri = inject("mongoUri");
if (!injectedMongoUri) {
  throw new Error("Test database URI missing: tests/globalSetup.js must run first (check vitest.config.mjs globalSetup).");
}
process.env.MONGODB_URI = injectedMongoUri;
process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
// Deliberately unset so tests exercise the safe, no-network default paths
// (log-transport email, "AI not configured") rather than depending on any
// developer's local .env.local secrets.
delete process.env.GEMINI_API_KEY;
delete process.env.EMAIL_HOST;
delete process.env.CLOUDINARY_CLOUD_NAME;
