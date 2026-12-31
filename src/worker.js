const encoder = new TextEncoder();
const decoder = new TextDecoder();
const PASSWORD_ITERATIONS = 310_000;
const SESSION_DAYS = 14;
const VISITOR_COOKIE_DAYS = 30;
const VISITOR_RETENTION_DAYS = 35;
const TERMS_VERSION = "2026-12-30";
const MAX_JSON_BYTES = 16 * 1024;
const FREE_LISTING_LIMIT = 5;
const CATEGORY_SET = new Set(["tools", "outdoors", "home", "hosting", "creative", "other"]);
const CONDITION_SET = new Set(["great", "good", "well-loved"]);
const REPORT_REASON_SET = new Set(["unsafe", "inaccurate", "prohibited", "other"]);
const HEX = "0123456789abcdef";
const DUMMY_SALT = "00000000000000000000000000000000";
const DUMMY_HASH = "0000000000000000000000000000000000000000000000000000000000000000";

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function failure(status, message, extra = {}) {
  return json({ error: message, ...extra }, status);
}

function bytesToHex(bytes) {
  let value = "";
  for (const byte of bytes) value += HEX[byte >>> 4] + HEX[byte & 15];
  return value;
}

function hexToBytes(value) {
  if (!/^(?:[\da-f]{2})+$/i.test(value)) return new Uint8Array();
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function bytesToBase64Url(bytes) {
  let raw = "";
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function safeEqual(left, right) {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) difference |= (a[index] || 0) ^ (b[index] || 0);
  return difference === 0;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length < 5 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) return null;
  return email;
}

function hasValidSignupConsent(body) {
  return body?.adultConfirmed === true && body?.termsVersion === TERMS_VERSION;
}

function cleanText(value, min, max) {
  if (typeof value !== "string") return null;
  const text = value.normalize("NFKC").trim();
  if (text.length < min || text.length > max) return null;
  return text;
}

function containsPrivateDetails(value) {
  const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/iu;
  const phone = /(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}/u;
  const street = /\b\d{1,6}\s+[\p{L}\d.'-]+(?:\s+[\p{L}\d.'-]+){0,4}\s+(?:street|st\.?|avenue|ave\.?|road|rd\.?|lane|ln\.?|drive|dr\.?|court|ct\.?|circle|cir\.?|boulevard|blvd\.?|highway|hwy\.?|way|place|pl\.?|terrace|ter\.?)\b/iu;
  return email.test(value) || phone.test(value) || street.test(value);
}

function isSafePublicDisplayName(value) {
  return typeof value === "string" && !containsPrivateDetails(value) && !/^\d{1,6}\s+\p{L}/u.test(value);
}

function publicUser(row) {
  return { id: row.id, displayName: row.display_name, plan: row.plan };
}

function cookieName(url) {
  return url.protocol === "https:" ? "__Host-commonbox_session" : "commonbox_session";
}

function sessionCookie(request, token, maxAge) {
  const url = new URL(request.url);
  const secure = url.protocol === "https:";
  const name = cookieName(url);
  const attributes = [`${name}=${token}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
}

function cookieToken(request) {
  const name = cookieName(new URL(request.url));
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    const token = part.slice(separator + 1).trim();
    return /^[\w-]{40,64}$/u.test(token) ? token : null;
  }
  return null;
}

async function readJson(request) {
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "Send this request as JSON.");
  }
  const length = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(length) && length > MAX_JSON_BYTES) throw new HttpError(413, "That request is too large.");
  const raw = await request.text();
  if (encoder.encode(raw).byteLength > MAX_JSON_BYTES) throw new HttpError(413, "That request is too large.");
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Object required");
    return value;
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
}

function requireSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin || origin !== new URL(request.url).origin) throw new HttpError(403, "This request did not come from Commonbox.");
}

async function rateLimit(binding, key, message) {
  if (!binding || typeof binding.limit !== "function") throw new Error("Rate limiting is not configured.");
  const result = await binding.limit({ key });
  if (!result.success) throw new HttpError(429, message, { retryAfter: 60 });
}

function requestIp(request) {
  return request.headers.get("CF-Connecting-IP") || "local-development";
}

async function authenticate(request, env) {
  const token = cookieToken(request);
  if (!token) return null;
  const tokenHash = await sha256(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT users.id, users.email, users.display_name, users.plan, sessions.token_hash
     FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires_at > ? LIMIT 1`,
  ).bind(tokenHash, now).first();
  if (!row) return null;
  return { ...row, tokenHash };
}

function requireUser(user) {
  if (!user) throw new HttpError(401, "Sign in to continue.");
  return user;
}

async function createSession(request, env, userId) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = bytesToBase64Url(bytes);
  const tokenHash = await sha256(token);
  const now = Date.now();
  const expiresAt = now + SESSION_DAYS * 24 * 60 * 60 * 1000;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    env.DB.prepare("INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(tokenHash, userId, expiresAt, now),
  ]);
  return sessionCookie(request, token, SESSION_DAYS * 24 * 60 * 60);
}

async function clearSession(request, env, user) {
  if (user?.tokenHash) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(user.tokenHash).run();
  return sessionCookie(request, "", 0);
}

async function accountSnapshot(env, userId) {
  const [user, listingRows, requestRows] = await Promise.all([
    env.DB.prepare("SELECT id, email, display_name, password_salt, plan FROM users WHERE id = ?").bind(userId).first(),
    env.DB.prepare("SELECT id, title, category, condition, area, state, created_at FROM listings WHERE owner_id = ? ORDER BY created_at DESC LIMIT 100").bind(userId).all(),
    env.DB.prepare(
      `SELECT r.id, r.listing_id, r.borrower_id, r.owner_id, r.message, r.status, r.created_at,
              l.title AS listing_title, borrower.display_name AS borrower_name, owner.display_name AS owner_name
       FROM borrow_requests r
       JOIN listings l ON l.id = r.listing_id
       JOIN users borrower ON borrower.id = r.borrower_id
       JOIN users owner ON owner.id = r.owner_id
       WHERE r.borrower_id = ? OR r.owner_id = ?
       ORDER BY r.created_at DESC LIMIT 100`,
    ).bind(userId, userId).all(),
  ]);
  const requests = (requestRows.results || []).map((row) => ({
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    borrowerId: row.borrower_id,
    borrowerName: row.borrower_name,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
    isOwner: row.owner_id === userId,
  }));
  const adminEmails = new Set(String(env.ADMIN_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean));
  return {
    user: { ...publicUser(user), passwordSalt: user.password_salt, isAdmin: adminEmails.has(user.email) },
    listings: (listingRows.results || []).map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      condition: row.condition,
      area: row.area,
      state: row.state,
      createdAt: row.created_at,
    })),
    requests,
    billingReady: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_ID && env.STRIPE_WEBHOOK_SECRET),
  };
}

async function listListings(request, env) {
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").normalize("NFKC").trim().slice(0, 80);
  const category = url.searchParams.get("category") || "";
  const area = (url.searchParams.get("area") || "").trim().slice(0, 40);
  const where = ["listings.state = 'active'"];
  const values = [];
  if (query) {
    where.push("(listings.title LIKE ? OR listings.description LIKE ? OR listings.area LIKE ?)");
    const term = `%${query}%`;
    values.push(term, term, term);
  }
  if (CATEGORY_SET.has(category)) {
    where.push("listings.category = ?");
    values.push(category);
  }
  if (area) {
    where.push("listings.area LIKE ?");
    values.push(`%${area}%`);
  }
  const rows = await env.DB.prepare(
    `SELECT listings.id, listings.owner_id, listings.title, listings.description, listings.category,
            listings.condition, listings.area, listings.created_at, users.display_name AS owner_name
     FROM listings JOIN users ON users.id = listings.owner_id
     WHERE ${where.join(" AND ")}
     ORDER BY listings.created_at DESC LIMIT 60`,
  ).bind(...values).all();
  return json({ listings: (rows.results || []).map((row) => ({
    id: row.id,
    ownerId: row.owner_id,
    ownerName: row.display_name,
    title: row.title,
    description: row.description,
    category: row.category,
    condition: row.condition,
    area: row.area,
    createdAt: row.created_at,
  })) });
}

async function register(request, env) {
  await rateLimit(env.AUTH_LIMITER, `${requestIp(request)}:auth`, "Too many account attempts. Try again in a minute.");
  const body = await readJson(request);
  const displayName = cleanText(body.displayName, 2, 40);
  const email = normalizeEmail(body.email);
  const salt = typeof body.salt === "string" ? body.salt.toLowerCase() : "";
  const passwordHash = typeof body.passwordHash === "string" ? body.passwordHash.toLowerCase() : "";
  if (!hasValidSignupConsent(body)) {
    throw new HttpError(400, "Confirm that you are at least 18 and accept the current Terms and Privacy notice.");
  }
  if (!displayName || !isSafePublicDisplayName(displayName) || !email || !/^[\da-f]{32}$/u.test(salt) || !/^[\da-f]{64}$/u.test(passwordHash)) {
    throw new HttpError(400, "Use a name of 2–40 characters without contact details, a valid email, and a password of 12–128 characters.");
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  try {
    await env.DB.prepare(
      "INSERT INTO users(id, email, display_name, password_salt, password_hash, adult_confirmed_at, terms_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, email, displayName, salt, passwordHash, now, TERMS_VERSION, now).run();
  } catch {
    throw new HttpError(409, "An account could not be created with those details.");
  }
  const cookie = await createSession(request, env, id);
  const snapshot = await accountSnapshot(env, id);
  return json(snapshot, 201, { "Set-Cookie": cookie });
}

async function passwordChallenge(request, env) {
  await rateLimit(env.AUTH_LIMITER, `${requestIp(request)}:challenge`, "Too many account attempts. Try again in a minute.");
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  if (!email) throw new HttpError(400, "Enter a valid email address.");
  const row = await env.DB.prepare("SELECT password_salt FROM users WHERE email = ? LIMIT 1").bind(email).first();
  return json({ salt: row?.password_salt || DUMMY_SALT, iterations: PASSWORD_ITERATIONS });
}

async function login(request, env) {
  await rateLimit(env.AUTH_LIMITER, `${requestIp(request)}:auth`, "Too many account attempts. Try again in a minute.");
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const passwordHash = typeof body.passwordHash === "string" ? body.passwordHash.toLowerCase() : "";
  if (!email || !/^[\da-f]{64}$/u.test(passwordHash)) throw new HttpError(400, "Enter a valid email and password.");
  const row = await env.DB.prepare(
    "SELECT id, email, display_name, password_salt, password_hash, plan FROM users WHERE email = ? LIMIT 1",
  ).bind(email).first();
  const matches = safeEqual(passwordHash, row?.password_hash || DUMMY_HASH);
  if (!row || !matches) throw new HttpError(401, "Email or password did not match.");
  const cookie = await createSession(request, env, row.id);
  const snapshot = await accountSnapshot(env, row.id);
  return json(snapshot, 200, { "Set-Cookie": cookie });
}

function readCookie(request, name) {
  const prefix = `${name}=`;
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const value = part.trim();
    if (value.startsWith(prefix)) return value.slice(prefix.length);
  }
  return "";
}

async function recordTrafficVisit(request, env) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:traffic`, "Traffic counter is busy. Try again shortly.");
  const secure = new URL(request.url).protocol === "https:";
  const cookieName = secure ? "__Host-commonbox_visitor" : "commonbox_visitor";
  let visitorToken = readCookie(request, cookieName);
  const shouldSetCookie = !/^[\da-z_-]{40,50}$/iu.test(visitorToken);
  if (shouldSetCookie) visitorToken = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const visitorHash = await sha256(visitorToken);
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const retentionDate = new Date(now - VISITOR_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM visitor_daily WHERE day < ?").bind(retentionDate),
    env.DB.prepare("INSERT OR IGNORE INTO visitor_daily(day, visitor_hash, created_at) VALUES (?, ?, ?)").bind(today, visitorHash, now),
  ]);
  const headers = {};
  if (shouldSetCookie) {
    headers["Set-Cookie"] = `${cookieName}=${visitorToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${VISITOR_COOKIE_DAYS * 24 * 60 * 60}${secure ? "; Secure" : ""}`;
  }
  return json({ ok: true }, 200, headers);
}

async function adminMetrics(env, user) {
  requireAdmin(user, env);
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const sevenDayStart = new Date(now - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const thirtyDayStart = new Date(now - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [members, listings, requests, reports, visitorsToday, visitors7d, visitors30d] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS count FROM users").first(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM listings WHERE state IN ('active', 'reserved')").first(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM borrow_requests").first(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM listing_reports WHERE state = 'open'").first(),
    env.DB.prepare("SELECT COUNT(*) AS count FROM visitor_daily WHERE day = ?").bind(today).first(),
    env.DB.prepare("SELECT COUNT(DISTINCT visitor_hash) AS count FROM visitor_daily WHERE day >= ?").bind(sevenDayStart).first(),
    env.DB.prepare("SELECT COUNT(DISTINCT visitor_hash) AS count FROM visitor_daily WHERE day >= ?").bind(thirtyDayStart).first(),
  ]);
  return json({ metrics: {
    members: Number(members?.count || 0),
    activeListings: Number(listings?.count || 0),
    borrowRequests: Number(requests?.count || 0),
    openReports: Number(reports?.count || 0),
    uniqueBrowsersToday: Number(visitorsToday?.count || 0),
    uniqueBrowsers7d: Number(visitors7d?.count || 0),
    uniqueBrowsers30d: Number(visitors30d?.count || 0),
  } });
}

async function createListing(request, env, user) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:listing`, "Too many listing changes. Try again in a minute.");
  const body = await readJson(request);
  const title = cleanText(body.title, 3, 80);
  const description = typeof body.description === "string" ? body.description.normalize("NFKC").trim().slice(0, 500) : "";
  const area = cleanText(body.area, 2, 40);
  const category = typeof body.category === "string" ? body.category : "";
  const condition = typeof body.condition === "string" ? body.condition : "";
  if (!title || !area || !CATEGORY_SET.has(category) || !CONDITION_SET.has(condition)) {
    throw new HttpError(400, "Add an item name, a neighborhood, a valid category, and a condition.");
  }
  if (containsPrivateDetails(title) || containsPrivateDetails(description) || containsPrivateDetails(area) || /^\d{1,6}\s+\p{L}/u.test(area)) {
    throw new HttpError(400, "Keep phone numbers, email addresses, and street addresses out of public listings.");
  }
  const countRow = await env.DB.prepare("SELECT COUNT(*) AS count FROM listings WHERE owner_id = ? AND state IN ('active', 'reserved')").bind(user.id).first();
  if (user.plan !== "pro" && Number(countRow?.count || 0) >= FREE_LISTING_LIMIT) {
    throw new HttpError(402, "Your free shelf holds up to five active listings. Host Pro unlocks unlimited items.", { upgradeRequired: true });
  }
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO listings(id, owner_id, title, description, category, condition, area, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, user.id, title, description, category, condition, area, now, now).run();
  return json({ listing: { id, title, description, category, condition, area, ownerId: user.id, ownerName: user.display_name, state: "active", createdAt: now } }, 201);
}

async function createRequest(request, env, user) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:request`, "Too many borrow requests. Try again in a minute.");
  const body = await readJson(request);
  const listingId = typeof body.listingId === "string" ? body.listingId : "";
  const message = cleanText(body.message, 10, 800);
  if (!/^[\da-f-]{36}$/iu.test(listingId) || !message) throw new HttpError(400, "Choose an item and write a short note to its owner.");
  const listing = await env.DB.prepare("SELECT id, owner_id, state FROM listings WHERE id = ? LIMIT 1").bind(listingId).first();
  if (!listing || listing.state !== "active") throw new HttpError(404, "That item is no longer available.");
  if (listing.owner_id === user.id) throw new HttpError(400, "You cannot request your own item.");
  const existing = await env.DB.prepare(
    "SELECT id FROM borrow_requests WHERE listing_id = ? AND borrower_id = ? AND status = 'pending' LIMIT 1",
  ).bind(listingId, user.id).first();
  if (existing) throw new HttpError(409, "You already have a pending request for this item.");
  const id = crypto.randomUUID();
  const now = Date.now();
  try {
    await env.DB.prepare(
      "INSERT INTO borrow_requests(id, listing_id, borrower_id, owner_id, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, listingId, user.id, listing.owner_id, message, now, now).run();
  } catch {
    throw new HttpError(409, "A request for this item could not be created. Refresh the shelf and try again.");
  }
  return json({ request: { id, listingId, status: "pending", createdAt: now } }, 201);
}

async function createReport(request, env, user) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:report`, "Too many reports. Try again in a minute.");
  const body = await readJson(request);
  const listingId = typeof body.listingId === "string" ? body.listingId : "";
  const reason = typeof body.reason === "string" ? body.reason : "";
  const details = typeof body.details === "string" ? body.details.normalize("NFKC").trim().slice(0, 500) : "";
  if (!/^[\da-f-]{36}$/iu.test(listingId) || !REPORT_REASON_SET.has(reason)) throw new HttpError(400, "Choose an item and a report reason.");
  const listing = await env.DB.prepare("SELECT id, owner_id, state FROM listings WHERE id = ? LIMIT 1").bind(listingId).first();
  if (!listing || listing.state === "archived") throw new HttpError(404, "That listing is no longer available.");
  if (listing.owner_id === user.id) throw new HttpError(400, "You cannot report your own listing.");
  const id = crypto.randomUUID();
  const now = Date.now();
  try {
    await env.DB.prepare(
      "INSERT INTO listing_reports(id, listing_id, reporter_id, reason, details, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, listingId, user.id, reason, details, now, now).run();
  } catch {
    throw new HttpError(409, "You already have an open report for this item.");
  }
  return json({ ok: true }, 201);
}

function requireAdmin(user, env) {
  const emails = new Set(String(env.ADMIN_EMAILS || "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean));
  if (!emails.has(user.email)) throw new HttpError(403, "This action is limited to Commonbox operators.");
}

async function listAdminReports(env, user) {
  requireAdmin(user, env);
  const rows = await env.DB.prepare(
    `SELECT reports.id, reports.listing_id, reports.reporter_id, reports.reason, reports.details,
            reports.created_at, listings.title AS listing_title, listings.state AS listing_state,
            users.display_name AS reporter_name
     FROM listing_reports reports
     JOIN listings ON listings.id = reports.listing_id
     JOIN users ON users.id = reports.reporter_id
     WHERE reports.state = 'open' ORDER BY reports.created_at ASC LIMIT 100`,
  ).all();
  return json({ reports: (rows.results || []).map((row) => ({
    id: row.id,
    listingId: row.listing_id,
    listingTitle: row.listing_title,
    listingState: row.listing_state,
    reporterName: row.reporter_name,
    reason: row.reason,
    details: row.details,
    createdAt: row.created_at,
  })) });
}

async function updateAdminReport(request, env, user, reportId) {
  requireAdmin(user, env);
  const body = await readJson(request);
  if (body.action !== "resolve" && body.action !== "hide") throw new HttpError(400, "Choose a valid moderation action.");
  const report = await env.DB.prepare("SELECT id, listing_id FROM listing_reports WHERE id = ? AND state = 'open' LIMIT 1").bind(reportId).first();
  if (!report) throw new HttpError(404, "That report is already closed or unavailable.");
  const now = Date.now();
  if (body.action === "resolve") {
    const result = await env.DB.prepare("UPDATE listing_reports SET state = 'resolved', updated_at = ? WHERE id = ? AND state = 'open'").bind(now, reportId).run();
    if (!result.meta.changes) throw new HttpError(409, "That report has already been reviewed.");
  } else {
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE listings SET state = 'archived', updated_at = ? WHERE id = ? AND state <> 'archived'").bind(now, report.listing_id),
      env.DB.prepare("UPDATE borrow_requests SET status = 'declined', updated_at = ? WHERE listing_id = ? AND status = 'pending'").bind(now, report.listing_id),
      env.DB.prepare("UPDATE listing_reports SET state = 'resolved', updated_at = ? WHERE id = ? AND state = 'open'").bind(now, reportId),
    ]);
    if (!results[2]?.meta?.changes) throw new HttpError(409, "That report has already been reviewed.");
  }
  return json({ ok: true });
}

async function updateRequest(request, env, user, requestId) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:request-update`, "Too many request changes. Try again in a minute.");
  const body = await readJson(request);
  const action = body.action;
  const now = Date.now();
  if (action === "decline") {
    const result = await env.DB.prepare(
      "UPDATE borrow_requests SET status = 'declined', updated_at = ? WHERE id = ? AND owner_id = ? AND status = 'pending'",
    ).bind(now, requestId, user.id).run();
    if (!result.meta.changes) throw new HttpError(409, "That request has already changed.");
  } else if (action === "cancel") {
    const result = await env.DB.prepare(
      "UPDATE borrow_requests SET status = 'cancelled', updated_at = ? WHERE id = ? AND borrower_id = ? AND status = 'pending'",
    ).bind(now, requestId, user.id).run();
    if (!result.meta.changes) throw new HttpError(409, "That request has already changed.");
  } else if (action === "accept") {
    const results = await env.DB.batch([
      env.DB.prepare(
        `UPDATE listings SET state = 'reserved', reservation_request_id = ?, updated_at = ?
         WHERE owner_id = ? AND state = 'active'
           AND id = (SELECT listing_id FROM borrow_requests WHERE id = ? AND owner_id = ? AND status = 'pending')`,
      ).bind(requestId, now, user.id, requestId, user.id),
      env.DB.prepare(
        `UPDATE borrow_requests SET status = 'accepted', updated_at = ?
         WHERE id = ? AND owner_id = ? AND status = 'pending'
           AND EXISTS (SELECT 1 FROM listings WHERE id = borrow_requests.listing_id AND reservation_request_id = ?)`,
      ).bind(now, requestId, user.id, requestId),
      env.DB.prepare(
        `UPDATE borrow_requests SET status = 'declined', updated_at = ?
         WHERE status = 'pending' AND id <> ?
           AND listing_id = (SELECT listing_id FROM borrow_requests WHERE id = ? AND status = 'accepted')
           AND EXISTS (SELECT 1 FROM listings WHERE id = borrow_requests.listing_id AND reservation_request_id = ?)`,
      ).bind(now, requestId, requestId, requestId),
    ]);
    if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) throw new HttpError(409, "This item or request is no longer available.");
  } else if (action === "returned") {
    const results = await env.DB.batch([
      env.DB.prepare(
        "UPDATE borrow_requests SET status = 'returned', updated_at = ? WHERE id = ? AND owner_id = ? AND status = 'accepted'",
      ).bind(now, requestId, user.id),
      env.DB.prepare(
        `UPDATE listings SET state = 'active', reservation_request_id = NULL, updated_at = ?
         WHERE reservation_request_id = ? AND EXISTS (SELECT 1 FROM borrow_requests WHERE id = ? AND status = 'returned')`,
      ).bind(now, requestId, requestId),
    ]);
    if (!results[0]?.meta?.changes) throw new HttpError(409, "That exchange is not waiting for a return.");
  } else {
    throw new HttpError(400, "Choose a valid request action.");
  }
  return json({ ok: true });
}

async function archiveListing(request, env, user, listingId) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:listing-update`, "Too many listing changes. Try again in a minute.");
  const body = await readJson(request);
  if (body.action !== "archive") throw new HttpError(400, "Choose a valid listing action.");
  const result = await env.DB.prepare(
    `UPDATE listings SET state = 'archived', updated_at = ?
     WHERE id = ? AND owner_id = ? AND state = 'active'
       AND NOT EXISTS (SELECT 1 FROM borrow_requests WHERE listing_id = ? AND status IN ('pending', 'accepted'))`,
  ).bind(Date.now(), listingId, user.id, listingId).run();
  if (!result.meta.changes) throw new HttpError(409, "Resolve open borrow requests before archiving this item.");
  return json({ ok: true });
}

async function listMessages(env, user, requestId) {
  const requestRow = await env.DB.prepare(
    "SELECT id FROM borrow_requests WHERE id = ? AND status = 'accepted' AND (borrower_id = ? OR owner_id = ?) LIMIT 1",
  ).bind(requestId, user.id, user.id).first();
  if (!requestRow) throw new HttpError(404, "Messages are available after an owner accepts the request.");
  const rows = await env.DB.prepare(
    `SELECT messages.id, messages.sender_id, messages.body, messages.created_at, users.display_name AS sender_name
     FROM messages JOIN users ON users.id = messages.sender_id
     WHERE messages.request_id = ? ORDER BY messages.created_at ASC LIMIT 150`,
  ).bind(requestId).all();
  return json({ messages: (rows.results || []).map((row) => ({ id: row.id, senderId: row.sender_id, senderName: row.sender_name, body: row.body, createdAt: row.created_at })) });
}

async function createMessage(request, env, user, requestId) {
  await rateLimit(env.WRITE_LIMITER, `${requestIp(request)}:message`, "Too many messages. Try again in a minute.");
  const body = await readJson(request);
  const text = cleanText(body.message, 2, 1000);
  if (!text) throw new HttpError(400, "Write a message between 2 and 1,000 characters.");
  const allowed = await env.DB.prepare(
    "SELECT id FROM borrow_requests WHERE id = ? AND status = 'accepted' AND (borrower_id = ? OR owner_id = ?) LIMIT 1",
  ).bind(requestId, user.id, user.id).first();
  if (!allowed) throw new HttpError(404, "Messages are available after an owner accepts the request.");
  const id = crypto.randomUUID();
  const now = Date.now();
  await env.DB.prepare("INSERT INTO messages(id, request_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, requestId, user.id, text, now).run();
  return json({ message: { id, senderId: user.id, senderName: user.display_name, body: text, createdAt: now } }, 201);
}

async function startCheckout(request, env, user) {
  if (user.plan === "pro") throw new HttpError(409, "Host Pro is already active on this account.");
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_ID || !env.STRIPE_WEBHOOK_SECRET) {
    throw new HttpError(503, "Host Pro checkout is not configured yet.");
  }
  await rateLimit(env.WRITE_LIMITER, `${user.id}:checkout`, "A checkout was just started. Wait a minute and try again.");
  const origin = new URL(request.url).origin;
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", env.STRIPE_PRICE_ID);
  form.set("line_items[0][quantity]", "1");
  form.set("customer_email", user.email);
  form.set("success_url", `${origin}/?billing=complete`);
  form.set("cancel_url", `${origin}/?billing=cancelled#pricing`);
  form.set("client_reference_id", user.id);
  form.set("metadata[user_id]", user.id);
  form.set("subscription_data[metadata][user_id]", user.id);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(502, "Checkout could not be started. Please try again shortly.");
  }
  const result = await response.json();
  let checkout;
  try { checkout = new URL(result.url); } catch { throw new HttpError(502, "Checkout could not be started. Please try again shortly."); }
  if (checkout.protocol !== "https:" || checkout.hostname !== "checkout.stripe.com") throw new HttpError(502, "Checkout destination could not be verified.");
  return json({ url: checkout.href });
}

async function startBillingPortal(request, env, user) {
  if (!env.STRIPE_SECRET_KEY) throw new HttpError(503, "Billing management is not configured yet.");
  const row = await env.DB.prepare("SELECT stripe_customer_id FROM users WHERE id = ? LIMIT 1").bind(user.id).first();
  if (!row?.stripe_customer_id) throw new HttpError(409, "This account does not have a billing profile yet.");
  await rateLimit(env.WRITE_LIMITER, `${user.id}:billing-portal`, "A billing page was just opened. Try again in a minute.");
  const form = new URLSearchParams();
  form.set("customer", row.stripe_customer_id);
  form.set("return_url", `${new URL(request.url).origin}/#pricing`);
  const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new HttpError(502, "Billing management could not be opened. Please try again shortly.");
  }
  const result = await response.json();
  let portal;
  try { portal = new URL(result.url); } catch { throw new HttpError(502, "Billing destination could not be verified."); }
  if (portal.protocol !== "https:" || portal.hostname !== "billing.stripe.com") throw new HttpError(502, "Billing destination could not be verified.");
  return json({ url: portal.href });
}

async function deleteAccount(request, env, user) {
  await rateLimit(env.AUTH_LIMITER, `${requestIp(request)}:account-delete`, "Too many account changes. Try again in a minute.");
  const body = await readJson(request);
  const passwordHash = typeof body.passwordHash === "string" ? body.passwordHash.toLowerCase() : "";
  if (body.confirmation !== "DELETE" || !/^[\da-f]{64}$/u.test(passwordHash)) {
    throw new HttpError(400, "Confirm account deletion and enter your current password.");
  }
  const row = await env.DB.prepare("SELECT password_salt, password_hash, plan FROM users WHERE id = ? LIMIT 1").bind(user.id).first();
  if (!row) throw new HttpError(404, "This account is no longer available.");
  if (!safeEqual(passwordHash, row.password_hash)) throw new HttpError(401, "The password did not match.");
  if (row.plan === "pro") throw new HttpError(409, "Manage or cancel Host Pro before deleting this account.");
  const result = await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
  if (!result.meta.changes) throw new HttpError(404, "This account is no longer available.");
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, "", 0) });
}

function parseStripeHeader(value) {
  const result = { timestamp: null, signatures: [] };
  for (const entry of (value || "").split(",")) {
    const separator = entry.indexOf("=");
    if (separator < 1) continue;
    const key = entry.slice(0, separator).trim();
    const content = entry.slice(separator + 1).trim();
    if (key === "t" && /^\d+$/u.test(content)) result.timestamp = Number(content);
    if (key === "v1" && /^[\da-f]{64}$/iu.test(content)) result.signatures.push(content.toLowerCase());
  }
  return result;
}

async function verifyStripeSignature(rawBody, header, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const parsed = parseStripeHeader(header);
  if (!parsed.timestamp || parsed.signatures.length === 0 || Math.abs(nowSeconds - parsed.timestamp) > 300) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${parsed.timestamp}.${rawBody}`));
  const expected = bytesToHex(new Uint8Array(signature));
  return parsed.signatures.some((candidate) => safeEqual(candidate, expected));
}

async function stripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) throw new HttpError(503, "Billing webhooks are not configured.");
  const length = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(length) && length > 64 * 1024) throw new HttpError(413, "Webhook payload is too large.");
  const rawBody = await request.text();
  if (encoder.encode(rawBody).byteLength > 64 * 1024) throw new HttpError(413, "Webhook payload is too large.");
  const valid = await verifyStripeSignature(rawBody, request.headers.get("Stripe-Signature"), env.STRIPE_WEBHOOK_SECRET);
  if (!valid) throw new HttpError(400, "Webhook signature did not match.");
  let event;
  try { event = JSON.parse(rawBody); } catch { throw new HttpError(400, "Webhook payload was not valid JSON."); }
  if (!event || typeof event.id !== "string" || !Number.isInteger(event.created)) throw new HttpError(400, "Webhook payload is missing required fields.");

  const now = Date.now();
  const created = event.created * 1000;
  const statements = [env.DB.prepare("INSERT OR IGNORE INTO billing_events(event_id, created_at, processed_at) VALUES (?, ?, ?)").bind(event.id, created, now)];
  const object = event.data?.object || {};
  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const userId = object.metadata?.user_id;
    if (typeof userId === "string" && /^[\da-f-]{36}$/iu.test(userId)) {
      const active = (object.status === "active" || object.status === "trialing") && event.type !== "customer.subscription.deleted";
      statements.push(env.DB.prepare(
        `UPDATE users SET plan = ?, stripe_customer_id = ?, stripe_subscription_id = ?, stripe_event_created = ?
         WHERE id = ? AND (stripe_event_created IS NULL OR stripe_event_created <= ?)`,
      ).bind(active ? "pro" : "free", typeof object.customer === "string" ? object.customer : null, typeof object.id === "string" ? object.id : null, created, userId, created));
    }
  }
  if (event.type === "checkout.session.completed" && object.mode === "subscription") {
    const userId = object.metadata?.user_id || object.client_reference_id;
    if (typeof userId === "string" && /^[\da-f-]{36}$/iu.test(userId)) {
      statements.push(env.DB.prepare(
        `UPDATE users SET stripe_customer_id = ?, stripe_subscription_id = ?
         WHERE id = ? AND (stripe_customer_id IS NULL OR stripe_customer_id = ?)`,
      ).bind(typeof object.customer === "string" ? object.customer : null, typeof object.subscription === "string" ? object.subscription : null, userId, typeof object.customer === "string" ? object.customer : ""));
    }
  }
  await env.DB.batch(statements);
  return json({ received: true });
}

async function routeApi(request, env, url) {
  const method = request.method.toUpperCase();
  const path = url.pathname;
  if (method === "GET" && path === "/api/health") {
    return json({ status: "ok", billingReady: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_ID && env.STRIPE_WEBHOOK_SECRET) });
  }
  if (method === "GET" && path === "/api/listings") return listListings(request, env);
  if (method === "POST" && path === "/api/webhooks/stripe") return stripeWebhook(request, env);

  if (method === "POST" || method === "PATCH" || method === "DELETE") requireSameOrigin(request);
  if (method === "POST" && path === "/api/auth/register") return register(request, env);
  if (method === "POST" && path === "/api/auth/challenge") return passwordChallenge(request, env);
  if (method === "POST" && path === "/api/auth/login") return login(request, env);
  if (method === "POST" && path === "/api/traffic/visit") return recordTrafficVisit(request, env);
  if (method === "POST" && path === "/api/auth/logout") {
    const user = await authenticate(request, env);
    const cookie = await clearSession(request, env, user);
    return json({ ok: true }, 200, { "Set-Cookie": cookie });
  }

  const user = requireUser(await authenticate(request, env));
  if (method === "GET" && path === "/api/me") return json(await accountSnapshot(env, user.id));
  if (method === "GET" && path === "/api/admin/metrics") return adminMetrics(env, user);
  if (method === "POST" && path === "/api/listings") return createListing(request, env, user);
  if (method === "POST" && path === "/api/requests") return createRequest(request, env, user);
  if (method === "POST" && path === "/api/reports") return createReport(request, env, user);
  if (method === "GET" && path === "/api/admin/reports") return listAdminReports(env, user);
  if (method === "POST" && path === "/api/billing/checkout") return startCheckout(request, env, user);
  if (method === "POST" && path === "/api/billing/portal") return startBillingPortal(request, env, user);
  if (method === "POST" && path === "/api/account/delete") return deleteAccount(request, env, user);

  const listingMatch = path.match(/^\/api\/listings\/([\da-f-]{36})$/iu);
  if (method === "PATCH" && listingMatch) return archiveListing(request, env, user, listingMatch[1]);
  const messagesMatch = path.match(/^\/api\/requests\/([\da-f-]{36})\/messages$/iu);
  if (method === "GET" && messagesMatch) return listMessages(env, user, messagesMatch[1]);
  if (method === "POST" && messagesMatch) return createMessage(request, env, user, messagesMatch[1]);
  const requestMatch = path.match(/^\/api\/requests\/([\da-f-]{36})$/iu);
  if (method === "PATCH" && requestMatch) return updateRequest(request, env, user, requestMatch[1]);
  const reportMatch = path.match(/^\/api\/admin\/reports\/([\da-f-]{36})$/iu);
  if (method === "PATCH" && reportMatch) return updateAdminReport(request, env, user, reportMatch[1]);
  throw new HttpError(404, "That API route was not found.");
}

function secureResponse(response, url) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("Content-Security-Policy", [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://checkout.stripe.com",
    ...(url.protocol === "https:" ? ["upgrade-insecure-requests"] : []),
  ].join("; "));
  if (url.protocol === "https:") headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      let response;
      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        response = await routeApi(request, env, url);
      } else {
        response = await env.ASSETS.fetch(request);
      }
      return secureResponse(response, url);
    } catch (error) {
      if (error instanceof HttpError) {
        const { retryAfter, ...publicExtra } = error.extra;
        const headers = error.status === 429 ? { "Retry-After": String(retryAfter || 60) } : {};
        return secureResponse(json({ error: error.message, ...publicExtra }, error.status, headers), url);
      }
      console.error("Commonbox request failed", { path: url.pathname, method: request.method });
      return secureResponse(failure(500, "Something went wrong. Try again shortly."), url);
    }
  },
};

export const internals = {
  normalizeEmail,
  cleanText,
  safeEqual,
  containsPrivateDetails,
  isSafePublicDisplayName,
  hasValidSignupConsent,
  TERMS_VERSION,
  REPORT_REASON_SET,
  parseStripeHeader,
  verifyStripeSignature,
  PASSWORD_ITERATIONS,
};
