import test from "node:test";
import assert from "node:assert/strict";
import { internals } from "../src/worker.js";

test("email normalization is lowercase and bounded", () => {
  assert.equal(internals.normalizeEmail("  RIVER@EXAMPLE.COM  "), "river@example.com");
  assert.equal(internals.normalizeEmail("not-an-email"), null);
  assert.equal(internals.normalizeEmail(`a${"x".repeat(250)}@example.com`), null);
});

test("field cleanup normalizes unicode and enforces lengths", () => {
  assert.equal(internals.cleanText("  cafe\u0301  ", 2, 10), "café");
  assert.equal(internals.cleanText("x", 2, 10), null);
  assert.equal(internals.cleanText("x".repeat(11), 2, 10), null);
});

test("public listing text rejects common contact and address patterns", () => {
  assert.equal(internals.containsPrivateDetails("Email me at person@example.com"), true);
  assert.equal(internals.containsPrivateDetails("Call 555-123-4567 before pickup"), true);
  assert.equal(internals.containsPrivateDetails("Meet at 123 Main Street"), true);
  assert.equal(internals.containsPrivateDetails("Two folding chairs, good condition"), false);
});

test("public display names reject contact details and street addresses", () => {
  assert.equal(internals.isSafePublicDisplayName("Jamie Rivera"), true);
  assert.equal(internals.isSafePublicDisplayName("person@example.com"), false);
  assert.equal(internals.isSafePublicDisplayName("555-123-4567"), false);
  assert.equal(internals.isSafePublicDisplayName("123 Main Street"), false);
});

test("registration requires explicit 18+ confirmation and the current policy version", () => {
  const consent = { adultConfirmed: true, termsVersion: internals.TERMS_VERSION };
  assert.equal(internals.hasValidSignupConsent(consent), true);
  assert.equal(internals.hasValidSignupConsent({ ...consent, adultConfirmed: false }), false);
  assert.equal(internals.hasValidSignupConsent({ ...consent, adultConfirmed: "true" }), false);
  assert.equal(internals.hasValidSignupConsent({ ...consent, termsVersion: "older-version" }), false);
});

test("constant-time comparison only accepts identical strings", () => {
  assert.equal(internals.safeEqual("same-value", "same-value"), true);
  assert.equal(internals.safeEqual("same-value", "different"), false);
  assert.equal(internals.safeEqual("", ""), true);
});

test("Stripe header parser collects v1 signatures and ignores other versions", () => {
  const signature = "a".repeat(64);
  assert.deepEqual(internals.parseStripeHeader(`t=1700000000,v0=ignored,v1=${signature}`), {
    timestamp: 1700000000,
    signatures: [signature],
  });
  assert.deepEqual(internals.parseStripeHeader("t=bad,v0=ignored"), { timestamp: null, signatures: [] });
});

test("Stripe webhook signatures validate body and freshness", async () => {
  const secret = "whsec_local-test-secret";
  const body = JSON.stringify({ id: "evt_local", type: "checkout.session.completed" });
  const timestamp = 1_800_000_000;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`));
  const signature = [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, "0")).join("");
  const header = `t=${timestamp},v1=${signature}`;

  assert.equal(await internals.verifyStripeSignature(body, header, secret, timestamp), true);
  assert.equal(await internals.verifyStripeSignature(`${body} `, header, secret, timestamp), false);
  assert.equal(await internals.verifyStripeSignature(body, header, secret, timestamp + 301), false);
});
