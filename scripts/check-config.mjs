import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const migration = readFileSync(new URL("../migrations/0001_initial.sql", import.meta.url), "utf8");
const consentMigration = readFileSync(new URL("../migrations/0003_signup_consent.sql", import.meta.url), "utf8");

assert.equal(config.name, "app", "Worker name must match the public app address");
assert.equal(config.main, "src/worker.js", "Worker entry point must be present");
assert.equal(config.assets?.binding, "ASSETS", "Static assets must be bound to the Worker");
assert.equal(config.assets?.run_worker_first, true, "Security headers must pass through the Worker");
assert.equal(config.d1_databases?.[0]?.binding, "DB", "D1 binding must be named DB");
assert.equal(config.d1_databases?.[0]?.database_name, "commonbox-db", "D1 database name must match the setup docs");
assert.ok(migration.includes("CREATE TABLE users"), "Initial D1 migration must create user records");
assert.ok(migration.includes("CREATE TABLE borrow_requests"), "Initial D1 migration must create borrow requests");
assert.equal(config.ratelimits?.length, 2, "Auth and write rate limits must both be configured");
assert.notEqual(config.ratelimits[0].namespace_id, config.ratelimits[1].namespace_id, "Rate-limit namespaces must be distinct");
assert.equal(config.observability?.issues?.enabled, true, "Worker Issues must be enabled for the production service");
assert.ok(consentMigration.includes("adult_confirmed_at"), "Signup consent time must be recorded");
assert.ok(consentMigration.includes("terms_version"), "Accepted terms version must be recorded");

console.log("Cloudflare bindings, observability, and signup schema are configured.");
