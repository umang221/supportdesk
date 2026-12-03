/**
 * Vitest globalSetup: runs ONCE per `vitest run`, in the main process, before
 * any test file. Starts a single in-memory MongoDB (mongodb-memory-server) that
 * every test file shares — the same "one database, files run serially" model
 * the suite always used, minus the need for a separately installed/running
 * local MongoDB. The connection string is handed to each worker through
 * Vitest's provide/inject (see tests/setup.js); it is never logged.
 *
 * The first run on a machine may download the pinned mongod binary. It is
 * cached in the user's home-directory MongoDB binary cache, outside the
 * project (so reinstalling node_modules does not clear it) — see the README's
 * "Running Tests" section.
 *
 * Optional override: set TEST_MONGODB_URI to use an existing MongoDB instead
 * (for example a CI service container). It is only accepted if it points at
 * localhost / 127.0.0.1 AND a database whose name ends in "_test", so the
 * suite can never be aimed at a development or production database.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const MONGOD_VERSION = "8.0.9";
const DEFAULT_DB_NAME = "supportdesk_test";
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1"]);
const MODELS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../server/models");

/**
 * Throws (without echoing the URI or any credentials) unless `rawUri` is a
 * plain single-host mongodb:// URI on localhost/127.0.0.1 whose database name
 * ends in "_test". Returns the URI unchanged when it is acceptable.
 */
function assertSafeOverride(rawUri) {
  let url;
  try {
    url = new URL(rawUri);
  } catch {
    throw new Error("TEST_MONGODB_URI is not a valid mongodb:// connection string.");
  }

  if (url.protocol !== "mongodb:") {
    throw new Error("TEST_MONGODB_URI must use the mongodb:// scheme (mongodb+srv:// is not allowed).");
  }
  if (!ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error("TEST_MONGODB_URI must point at localhost or 127.0.0.1; any other host is rejected.");
  }

  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!dbName.endsWith("_test")) {
    throw new Error('TEST_MONGODB_URI must name a database ending in "_test"; any other database is rejected.');
  }

  return rawUri;
}

/**
 * Mongoose builds indexes lazily in the background on first use. A brand-new
 * in-memory database has none, and some tests depend on unique indexes (for
 * example duplicate team/customer rejection via error code 11000), so build
 * every model's collection and indexes up front. Every file in
 * server/models is loaded (not just the barrel index.js, which omits some).
 */
async function initializeModels(uri) {
  const modelFiles = fs.readdirSync(MODELS_DIR).filter((file) => file.endsWith(".js") && file !== "index.js");
  for (const file of modelFiles) {
    await import(pathToFileURL(path.join(MODELS_DIR, file)).href);
  }

  await mongoose.connect(uri);
  try {
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  } finally {
    await mongoose.disconnect();
  }
}

export default async function setup({ provide }) {
  const override = process.env.TEST_MONGODB_URI;

  let uri;
  let server = null;
  if (override) {
    uri = assertSafeOverride(override);
  } else {
    server = await MongoMemoryServer.create({
      binary: { version: MONGOD_VERSION },
      instance: { dbName: DEFAULT_DB_NAME },
    });
    uri = server.getUri(DEFAULT_DB_NAME);
  }

  try {
    await initializeModels(uri);
  } catch (error) {
    if (server) {
      try {
        await server.stop();
      } catch {
        // Report the cleanup failure separately with a fixed message (the
        // stop error itself is deliberately not logged) and still rethrow the
        // ORIGINAL initialization error below, so a failing stop() can't hide
        // the real cause.
        console.error("Test setup: failed to stop the in-memory MongoDB during cleanup.");
      }
    }
    throw error;
  }

  provide("mongoUri", uri);

  return async function teardown() {
    if (server) await server.stop();
  };
}
