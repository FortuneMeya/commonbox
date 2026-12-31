const state = {
  user: null,
  listings: [],
  ownListings: [],
  requests: [],
  reports: [],
  metrics: null,
  category: "all",
  search: "",
  area: "",
  accountTab: "requests",
  currentListing: null,
  currentRequestId: null,
  billingReady: false,
  requestController: null,
};

const PASSWORD_ITERATIONS = 310_000;
const PASSWORD_SALT_BYTES = 16;

const categoryNames = {
  tools: "Tools",
  outdoors: "Outdoors",
  home: "Home",
  hosting: "Hosting",
  creative: "Creative",
  other: "Other",
};

const categoryMarks = {
  tools: "⌁",
  outdoors: "↟",
  home: "⌂",
  hosting: "✳",
  creative: "◒",
  other: "＋",
};

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function apiError(message, status = 0) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  let body;
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }
  const response = await fetch(path, {
    method: options.method || "GET",
    headers,
    body,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
  });
  let result = {};
  if (response.status !== 204) {
    try {
      result = await response.json();
    } catch {
      throw apiError("The server returned an unexpected response.", response.status);
    }
  }
  if (!response.ok) {
    throw apiError(result.error || "That action could not be completed.", response.status);
  }
  return result;
}

async function derivePasswordHash(password, saltHex, iterations = PASSWORD_ITERATIONS) {
  if (!window.crypto?.subtle) throw new Error("This browser does not support secure sign in. Try an up-to-date browser.");
  if (!/^[\da-f]{32}$/iu.test(saltHex) || !Number.isInteger(iterations) || iterations < PASSWORD_ITERATIONS || iterations > 1_000_000) {
    throw new Error("The secure sign-in challenge was invalid. Refresh the page and try again.");
  }
  const salt = new Uint8Array(saltHex.match(/.{2}/gu).map((byte) => Number.parseInt(byte, 16)));
  const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  return [...new Uint8Array(bits)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function makePasswordSalt() {
  const salt = window.crypto.getRandomValues(new Uint8Array(PASSWORD_SALT_BYTES));
  return [...salt].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function setMessage(element, text, isError = false) {
  if (!element) return;
  element.textContent = text || "";
  if (isError) element.dataset.error = "true";
  else delete element.dataset.error;
}

function toast(text, isError = false) {
  const region = $("#toast-region");
  const item = makeElement("div", "toast", text);
  item.dataset.error = isError ? "true" : "false";
  region.append(item);
  window.setTimeout(() => item.remove(), 4200);
}

function initials(name) {
  return (name || "N").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "N";
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
}

function setUser(user) {
  state.user = user || null;
  const signInButton = $("[data-action='auth']");
  const accountButtons = $$('[data-action="account"]');
  const listButtons = $$('[data-action="list"]');
  const billingButton = $("#manage-billing");
  const upgradeButton = $("#upgrade-button");
  const adminTab = $("#admin-tab");
  const metricsTab = $("#metrics-tab");
  if (!user?.isAdmin) state.metrics = null;
  if (signInButton) signInButton.hidden = Boolean(user);
  accountButtons.forEach((button) => { button.hidden = !user; });
  if (billingButton) billingButton.hidden = !user || user.plan !== "pro";
  if (upgradeButton) {
    upgradeButton.disabled = !state.billingReady || user?.plan === "pro";
    $("#upgrade-label").textContent = user?.plan === "pro"
      ? "Host Pro is active"
      : state.billingReady ? "Become a Host Pro" : "Paid plan coming soon";
  }
  if (adminTab) adminTab.hidden = !user?.isAdmin;
  if (metricsTab) metricsTab.hidden = !user?.isAdmin;
  listButtons.forEach((button) => {
    if (button.classList.contains("primary-nav")) return;
    button.setAttribute("aria-label", user ? "List an item on your shelf" : "Create an account to list an item");
  });
  if (user) {
    accountButtons.forEach((button) => {
      if (button.classList.contains("nav-link")) button.textContent = `Hi, ${user.displayName.split(" ")[0]}`;
    });
    $("#account-summary").textContent = `${user.displayName} · ${user.plan === "pro" ? "Host Pro" : "Free shelf"}`;
    $("#billing-note").textContent = user.plan === "pro"
      ? "Host Pro is active on this account. Manage or cancel it from My shelf."
      : state.billingReady ? "Secure monthly checkout · $8/month."
        : "Paid checkout is not active in this beta. No payment is taken.";
  } else {
    $("#billing-note").textContent = state.billingReady
      ? "Secure monthly checkout · $8/month."
      : "Paid checkout is not active in this beta. No payment is taken.";
  }
}

async function loadBillingAvailability() {
  try {
    const result = await api("/api/health");
    state.billingReady = Boolean(result.billingReady);
  } catch {
    state.billingReady = false;
  }
  setUser(state.user);
}

function categoryLabel(category) {
  return categoryNames[category] || "Other";
}

function renderListings() {
  const grid = $("#listing-grid");
  const empty = $("#empty-state");
  const summary = $("#results-summary");
  const matches = state.listings.filter((listing) => {
    if (state.category !== "all" && listing.category !== state.category) return false;
    if (state.area && !listing.area.toLowerCase().includes(state.area.toLowerCase())) return false;
    if (state.search) {
      const haystack = `${listing.title} ${listing.description} ${listing.area} ${listing.ownerName}`.toLowerCase();
      if (!haystack.includes(state.search.toLowerCase())) return false;
    }
    return true;
  });

  grid.replaceChildren();
  matches.forEach((listing) => grid.append(createListingCard(listing)));
  grid.hidden = matches.length === 0;
  empty.hidden = matches.length !== 0;
  summary.textContent = matches.length === 1 ? "1 useful thing on the shelf" : `${matches.length} useful things on the shelf`;
  const allChip = $('[data-category="all"]');
  const count = $('[data-count="all"]');
  if (count) count.textContent = String(state.listings.length);
  if (allChip) allChip.setAttribute("aria-label", `Everything, ${state.listings.length} items`);
}

function createListingCard(listing) {
  const article = makeElement("article", "listing-card");
  const art = makeElement("div", "listing-art");
  art.dataset.category = listing.category;
  art.setAttribute("aria-hidden", "true");
  art.append(makeElement("span", "listing-art-mark", categoryMarks[listing.category] || categoryMarks.other));

  const content = makeElement("div", "listing-content");
  const top = makeElement("div", "listing-card-top");
  top.append(makeElement("span", "listing-category", categoryLabel(listing.category)));
  top.append(makeElement("span", "listing-condition", listing.condition.replaceAll("-", " ")));

  const title = makeElement("h3", "", listing.title);
  const description = makeElement("p", "listing-description", listing.description || "A useful item, ready for a careful neighbor.");
  const owner = makeElement("div", "listing-owner");
  owner.append(makeElement("span", "owner-avatar", initials(listing.ownerName)));
  owner.append(makeElement("span", "", listing.ownerName));
  owner.append(makeElement("span", "listing-area", listing.area));

  const action = makeElement("button", "listing-action", listing.ownerId === state.user?.id ? "Your listing" : "Ask to borrow");
  action.type = "button";
  action.dataset.action = "request";
  action.dataset.listingId = listing.id;
  action.disabled = listing.ownerId === state.user?.id;
  if (action.disabled) action.title = "This is your item";

  content.append(top, title, description, owner, action);
  if (!action.disabled) {
    const report = makeElement("button", "report-action", "Report this listing");
    report.type = "button";
    report.dataset.action = "report";
    report.dataset.listingId = listing.id;
    content.append(report);
  }
  article.append(art, content);
  return article;
}

async function loadListings() {
  const grid = $("#listing-grid");
  grid.setAttribute("aria-busy", "true");
  $("#results-summary").textContent = "Loading the shelf…";
  try {
    const result = await api("/api/listings");
    state.listings = Array.isArray(result.listings) ? result.listings : [];
    $("#preview-note").hidden = true;
    renderListings();
  } catch (error) {
    state.listings = [];
    grid.hidden = true;
    $("#empty-state").hidden = true;
    $("#preview-note").hidden = false;
    $("#results-summary").textContent = "The local shelf could not load right now.";
  } finally {
    grid.setAttribute("aria-busy", "false");
  }
}

function openAuth(mode = "login", afterAuth = "") {
  const dialog = $("#auth-dialog");
  dialog.dataset.mode = mode;
  dialog.dataset.afterAuth = afterAuth;
  const isRegister = mode === "register";
  $("#auth-title").textContent = isRegister ? "Make a little room." : "Welcome back.";
  $("#auth-copy").textContent = isRegister
    ? "Create your account to borrow or lend with people nearby. Email is not verified and password recovery is not available yet, so use a unique password."
    : "Sign in to request an item or add something to the shelf.";
  $("#auth-submit").textContent = isRegister ? "Create account" : "Sign in";
  $("#auth-switch-copy").textContent = isRegister ? "Already have an account?" : "New to Commonbox?";
  $('[data-action="toggle-auth"]').textContent = isRegister ? "Sign in" : "Create an account";
  $("#name-field").hidden = !isRegister;
  $("#name-field input").required = isRegister;
  $("#age-field").hidden = !isRegister;
  $("#age-confirmation").required = isRegister;
  $("#auth-form [name='password']").autocomplete = isRegister ? "new-password" : "current-password";
  $("#auth-form").reset();
  setMessage($("#auth-message"), "");
  dialog.showModal();
  (isRegister ? $("#name-field input") : $("#auth-form [name='email']")).focus();
}

function openListingForm() {
  if (!state.user) {
    openAuth("register", "list");
    return;
  }
  $("#listing-form").reset();
  setMessage($("#listing-message"), "");
  $("#listing-dialog").showModal();
  $("#listing-form [name='title']").focus();
}

function openRequestForm(listingId) {
  const listing = state.listings.find((item) => item.id === listingId);
  if (!listing) return;
  if (!state.user) {
    openAuth("register", `request:${listingId}`);
    return;
  }
  if (listing.ownerId === state.user.id) {
    toast("You cannot request your own item.", true);
    return;
  }
  state.currentListing = listing;
  $("#request-item-label").textContent = `${listing.title} · ${listing.area}`;
  $("#request-form").reset();
  setMessage($("#request-message"), "");
  $("#request-dialog").showModal();
  $("#request-form textarea").focus();
}

function openReportForm(listingId) {
  const listing = state.listings.find((item) => item.id === listingId);
  if (!listing) return;
  if (!state.user) {
    openAuth("login", `report:${listingId}`);
    return;
  }
  if (listing.ownerId === state.user.id) {
    toast("You cannot report your own listing.", true);
    return;
  }
  state.currentListing = listing;
  $("#report-item-label").textContent = `${listing.title} · ${listing.area}`;
  $("#report-form").reset();
  setMessage($("#report-message"), "");
  $("#report-dialog").showModal();
}

async function refreshSession() {
  try {
    const result = await api("/api/me");
    state.billingReady = Boolean(result.billingReady);
    setUser(result.user);
    state.ownListings = result.listings || [];
    state.requests = result.requests || [];
    return true;
  } catch (error) {
    if (error.status === 401) {
      setUser(null);
      state.ownListings = [];
      state.requests = [];
      return false;
    }
    return false;
  }
}

function openAccount(tab = "requests") {
  if (!state.user) {
    openAuth("login", "account");
    return;
  }
  state.accountTab = tab;
  $("#account-dialog").showModal();
  renderAccountTab();
  refreshAccount();
}

async function refreshAccount() {
  const panel = $("#account-panel");
  panel.setAttribute("aria-busy", "true");
  try {
    await refreshSession();
    if (!state.user) {
      $("#account-dialog").close();
      openAuth("login", "account");
      return;
    }
    renderAccountTab();
  } catch {
    setMessage($("#account-message"), "Could not refresh your shelf. Try again in a moment.", true);
  } finally {
    panel.setAttribute("aria-busy", "false");
  }
}

function renderAccountTab() {
  const panel = $("#account-panel");
  const tabs = $$('[data-account-tab]');
  tabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.accountTab === state.accountTab)));
  panel.replaceChildren();
  if (state.accountTab === "reports") {
    if (!state.user?.isAdmin) {
      panel.append(makeElement("p", "account-empty", "Operator access is required to review reports."));
      return;
    }
    if (state.reports.length === 0) {
      panel.append(makeElement("p", "account-empty", "No open reports. The shelf is clear."));
      return;
    }
    state.reports.forEach((report) => panel.append(createAdminReportEntry(report)));
    return;
  }
  if (state.accountTab === "metrics") {
    if (!state.user?.isAdmin) {
      panel.append(makeElement("p", "account-empty", "Operator access is required to view Commonbox activity."));
      return;
    }
    if (!state.metrics) {
      panel.append(makeElement("p", "account-empty", "Loading Commonbox activity…"));
      return;
    }
    const cards = makeElement("div", "admin-metrics");
    const entries = [
      ["Unique browsers today (UTC)", state.metrics.uniqueBrowsersToday],
      ["Unique browsers, 7 days", state.metrics.uniqueBrowsers7d],
      ["Unique browsers, 30 days", state.metrics.uniqueBrowsers30d],
      ["Registered members", state.metrics.members],
      ["Active listings", state.metrics.activeListings],
      ["Borrow requests", state.metrics.borrowRequests],
      ["Open reports", state.metrics.openReports],
    ];
    for (const [label, value] of entries) {
      const card = makeElement("article", "admin-metric-card");
      card.append(makeElement("strong", "admin-metric-value", new Intl.NumberFormat().format(value)));
      card.append(makeElement("span", "admin-metric-label", label));
      cards.append(card);
    }
    panel.append(cards);
    panel.append(makeElement("p", "admin-metrics-note", "Visitor counts are approximate unique browsers that opened the site with JavaScript enabled. One person may use more than one browser, and shared devices count once. Random first-party identifiers expire after 30 days; daily records older than 35 days are removed when the counter next runs."));
    return;
  }
  if (state.accountTab === "listings") {
    if (state.ownListings.length === 0) {
      panel.append(makeElement("p", "account-empty", "Your shelf is ready for its first item."));
      return;
    }
    state.ownListings.forEach((listing) => {
      const entry = makeElement("article", "account-entry");
      const top = makeElement("div", "account-entry-top");
      const heading = makeElement("div");
      heading.append(makeElement("h3", "", listing.title));
      heading.append(makeElement("p", "", `${listing.area} · ${categoryLabel(listing.category)}`));
      top.append(heading, makeElement("span", "entry-status", listing.state));
      entry.append(top);
      if (listing.state !== "archived") {
        const actions = makeElement("div", "account-entry-actions");
        const archive = makeElement("button", "mini-action", "Archive listing");
        archive.type = "button";
        archive.dataset.action = "archive-listing";
        archive.dataset.listingId = listing.id;
        actions.append(archive);
        entry.append(actions);
      }
      panel.append(entry);
    });
    return;
  }

  if (state.requests.length === 0) {
    panel.append(makeElement("p", "account-empty", "No borrow requests yet. Keep the shelf useful and check back soon."));
    return;
  }
  state.requests.forEach((request) => panel.append(createRequestEntry(request)));
}

function createAdminReportEntry(report) {
  const entry = makeElement("article", "account-entry");
  const top = makeElement("div", "account-entry-top");
  const details = makeElement("div");
  details.append(makeElement("h3", "", report.listingTitle));
  details.append(makeElement("p", "", `${report.reason} · reported by ${report.reporterName} · ${formatDate(report.createdAt)}`));
  top.append(details, makeElement("span", "entry-status", report.listingState));
  entry.append(top);
  if (report.details) entry.append(makeElement("p", "", report.details));
  const actions = makeElement("div", "account-entry-actions");
  actions.append(makeMiniAction("Resolve report", "update-report", report.id, "resolve"));
  actions.append(makeMiniAction("Hide listing", "update-report", report.id, "hide"));
  entry.append(actions);
  return entry;
}

function createRequestEntry(request) {
  const entry = makeElement("article", "account-entry");
  const top = makeElement("div", "account-entry-top");
  const details = makeElement("div");
  details.append(makeElement("h3", "", request.listingTitle));
  const otherPerson = request.isOwner ? request.borrowerName : request.ownerName;
  details.append(makeElement("p", "", `${request.isOwner ? "Requested by" : "From"} ${otherPerson} · ${formatDate(request.createdAt)}`));
  top.append(details, makeElement("span", "entry-status", request.status));
  entry.append(top, makeElement("p", "", request.message));

  const actions = makeElement("div", "account-entry-actions");
  if (request.status === "pending" && request.isOwner) {
    actions.append(makeMiniAction("Accept", "update-request", request.id, "accept"));
    actions.append(makeMiniAction("Decline", "update-request", request.id, "decline"));
  }
  if (request.status === "pending" && !request.isOwner) {
    actions.append(makeMiniAction("Cancel", "update-request", request.id, "cancel"));
  }
  if (request.status === "accepted") {
    actions.append(makeMiniAction("Open messages", "open-messages", request.id));
    if (request.isOwner) actions.append(makeMiniAction("Mark returned", "update-request", request.id, "returned"));
  }
  if (actions.childElementCount > 0) entry.append(actions);
  return entry;
}

function makeMiniAction(label, action, requestId, value = "") {
  const button = makeElement("button", "mini-action", label);
  button.type = "button";
  button.dataset.action = action;
  button.dataset.requestId = requestId;
  if (value) button.dataset.value = value;
  return button;
}

async function updateRequest(requestId, action) {
  try {
    await api(`/api/requests/${encodeURIComponent(requestId)}`, { method: "PATCH", body: { action } });
    await refreshAccount();
    await loadListings();
    toast(action === "accept" ? "Request accepted. You can coordinate in messages." : "Request updated.");
  } catch (error) {
    toast(error.message, true);
  }
}

async function archiveListing(listingId) {
  try {
    await api(`/api/listings/${encodeURIComponent(listingId)}`, { method: "PATCH", body: { action: "archive" } });
    await refreshAccount();
    await loadListings();
    toast("Listing archived.");
  } catch (error) {
    toast(error.message, true);
  }
}

async function loadAdminReports() {
  if (!state.user?.isAdmin) return;
  const panel = $("#account-panel");
  panel.setAttribute("aria-busy", "true");
  try {
    const result = await api("/api/admin/reports");
    state.reports = result.reports || [];
    renderAccountTab();
  } catch (error) {
    setMessage($("#account-message"), error.message, true);
  } finally {
    panel.setAttribute("aria-busy", "false");
  }
}

async function loadAdminMetrics() {
  if (!state.user?.isAdmin) return;
  const panel = $("#account-panel");
  panel.setAttribute("aria-busy", "true");
  try {
    const result = await api("/api/admin/metrics");
    state.metrics = result.metrics || null;
    renderAccountTab();
  } catch (error) {
    setMessage($("#account-message"), error.message, true);
  } finally {
    panel.setAttribute("aria-busy", "false");
  }
}

async function recordTrafficVisit() {
  try {
    await api("/api/traffic/visit", { method: "POST", body: {} });
  } catch {
    // Visitor totals are best-effort and must never block the shelf.
  }
}

async function updateAdminReport(reportId, action) {
  try {
    await api(`/api/admin/reports/${encodeURIComponent(reportId)}`, { method: "PATCH", body: { action } });
    await loadAdminReports();
    if (action === "hide") await loadListings();
    toast(action === "hide" ? "Listing hidden and report resolved." : "Report resolved.");
  } catch (error) {
    toast(error.message, true);
  }
}

async function openMessages(requestId) {
  state.currentRequestId = requestId;
  setMessage($("#messages-message"), "");
  const request = state.requests.find((item) => item.id === requestId);
  $("#messages-subtitle").textContent = request ? `${request.listingTitle} · share a public pickup spot and a clear return time.` : "Keep the exchange clear and kind.";
  $("#messages-dialog").showModal();
  await loadMessages();
}

async function loadMessages() {
  if (!state.currentRequestId) return;
  const list = $("#message-list");
  list.replaceChildren(makeElement("p", "account-empty", "Loading messages…"));
  try {
    const result = await api(`/api/requests/${encodeURIComponent(state.currentRequestId)}/messages`);
    list.replaceChildren();
    if (!result.messages?.length) {
      list.append(makeElement("p", "account-empty", "Start with a pickup time and a public meeting spot."));
      return;
    }
    result.messages.forEach((message) => {
      const bubble = makeElement("article", `message-bubble${message.senderId === state.user?.id ? " is-mine" : ""}`);
      bubble.append(makeElement("span", "", message.body));
      bubble.append(makeElement("small", "", `${message.senderName} · ${formatDate(message.createdAt)}`));
      list.append(bubble);
    });
    list.scrollTop = list.scrollHeight;
  } catch (error) {
    list.replaceChildren(makeElement("p", "account-empty", error.message));
  }
}

async function submitAuth(form) {
  const mode = $("#auth-dialog").dataset.mode;
  const values = new FormData(form);
  const email = values.get("email");
  const password = values.get("password");
  const submit = $("#auth-submit");
  submit.disabled = true;
  setMessage($("#auth-message"), mode === "register" ? "Securing your password and creating the account…" : "Checking your password securely…");
  try {
    const payload = { email };
    if (mode === "register") {
      const salt = makePasswordSalt();
      payload.salt = salt;
      payload.passwordHash = await derivePasswordHash(password, salt);
      payload.displayName = values.get("displayName");
      payload.adultConfirmed = values.get("adultConfirmed") === "on";
      payload.termsVersion = values.get("termsVersion");
    } else {
      const challenge = await api("/api/auth/challenge", { method: "POST", body: { email } });
      payload.passwordHash = await derivePasswordHash(password, challenge.salt, challenge.iterations);
    }
    const result = await api(mode === "register" ? "/api/auth/register" : "/api/auth/login", { method: "POST", body: payload });
    state.billingReady = Boolean(result.billingReady);
    setUser(result.user);
    state.ownListings = result.listings || [];
    state.requests = result.requests || [];
    $("#auth-dialog").close();
    toast(mode === "register" ? "Your shelf is ready." : `Welcome back, ${result.user.displayName.split(" ")[0]}.`);
    await loadListings();
    const next = $("#auth-dialog").dataset.afterAuth;
    if (next === "list") openListingForm();
    else if (next === "account") openAccount("requests");
    else if (next === "upgrade") await upgradePlan();
    else if (next.startsWith("report:")) openReportForm(next.slice(7));
    else if (next.startsWith("request:")) openRequestForm(next.slice(8));
  } catch (error) {
    setMessage($("#auth-message"), error.message, true);
  } finally {
    $("#auth-form [name='password']").value = "";
    submit.disabled = false;
  }
}

async function submitListing(form) {
  const submit = form.querySelector('[type="submit"]');
  const values = new FormData(form);
  const body = Object.fromEntries(values.entries());
  submit.disabled = true;
  setMessage($("#listing-message"), "Adding your item…");
  try {
    await api("/api/listings", { method: "POST", body });
    $("#listing-dialog").close();
    await loadListings();
    await refreshSession();
    toast("Your item is on the shelf.");
  } catch (error) {
    setMessage($("#listing-message"), error.message, true);
  } finally {
    submit.disabled = false;
  }
}

async function submitRequest(form) {
  if (!state.currentListing) return;
  const submit = form.querySelector('[type="submit"]');
  const values = new FormData(form);
  submit.disabled = true;
  setMessage($("#request-message"), "Sending your request…");
  try {
    await api("/api/requests", { method: "POST", body: { listingId: state.currentListing.id, message: values.get("message") } });
    $("#request-dialog").close();
    await refreshSession();
    toast("Request sent. The owner can reply in My shelf.");
  } catch (error) {
    setMessage($("#request-message"), error.message, true);
  } finally {
    submit.disabled = false;
  }
}

async function submitReport(form) {
  if (!state.currentListing) return;
  const values = new FormData(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  setMessage($("#report-message"), "Sending your report…");
  try {
    await api("/api/reports", { method: "POST", body: { listingId: state.currentListing.id, reason: values.get("reason"), details: values.get("details") } });
    $("#report-dialog").close();
    toast("Thanks. Your report is in the operator review queue.");
  } catch (error) {
    setMessage($("#report-message"), error.message, true);
  } finally {
    submit.disabled = false;
  }
}

async function submitMessage(form) {
  if (!state.currentRequestId) return;
  const values = new FormData(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    await api(`/api/requests/${encodeURIComponent(state.currentRequestId)}/messages`, { method: "POST", body: { message: values.get("message") } });
    form.reset();
    await loadMessages();
  } catch (error) {
    setMessage($("#messages-message"), error.message, true);
  } finally {
    submit.disabled = false;
  }
}

async function upgradePlan() {
  if (!state.user) {
    openAuth("register", "upgrade");
    return;
  }
  if (!state.billingReady) {
    toast("Host Pro checkout is being prepared. No payment will be taken yet.");
    return;
  }
  try {
    const result = await api("/api/billing/checkout", { method: "POST" });
    const checkout = new URL(result.url);
    if (checkout.protocol !== "https:" || checkout.hostname !== "checkout.stripe.com") throw apiError("The checkout destination could not be verified.");
    window.location.assign(checkout.href);
  } catch (error) {
    toast(error.message, true);
  }
}

async function logout() {
  try {
    await api("/api/auth/logout", { method: "POST", body: {} });
  } catch {
    // The local UI still clears if the session has already expired.
  }
  setUser(null);
  state.ownListings = [];
  state.requests = [];
  $("#account-dialog").close();
  await loadListings();
  toast("Signed out.");
}

function openDeleteAccount() {
  if (!state.user) {
    openAuth("login", "account");
    return;
  }
  if (state.user.plan === "pro") {
    toast("Open Manage Host Pro and cancel the subscription before deleting the account.", true);
    return;
  }
  $("#delete-form").reset();
  setMessage($("#delete-message"), "");
  $("#delete-dialog").showModal();
  $("#delete-form [name='password']").focus();
}

async function manageBilling() {
  try {
    const result = await api("/api/billing/portal", { method: "POST", body: {} });
    const portal = new URL(result.url);
    if (portal.protocol !== "https:" || portal.hostname !== "billing.stripe.com") throw apiError("The billing destination could not be verified.");
    window.location.assign(portal.href);
  } catch (error) {
    toast(error.message, true);
  }
}

async function submitAccountDeletion(form) {
  const values = new FormData(form);
  const submit = form.querySelector('[type="submit"]');
  submit.disabled = true;
  setMessage($("#delete-message"), "Removing your account and shelf data…");
  try {
    const passwordHash = await derivePasswordHash(values.get("password"), state.user.passwordSalt);
    await api("/api/account/delete", { method: "POST", body: { passwordHash, confirmation: values.get("confirmation") } });
    $("#delete-dialog").close();
    $("#account-dialog").close();
    setUser(null);
    state.ownListings = [];
    state.requests = [];
    await loadListings();
    toast("Your account and shelf data were deleted.");
  } catch (error) {
    setMessage($("#delete-message"), error.message, true);
  } finally {
    $("#delete-form [name='password']").value = "";
    submit.disabled = false;
  }
}

function resetFilters() {
  state.category = "all";
  state.search = "";
  state.area = "";
  $("#search-input").value = "";
  $("#area-input").value = "";
  $$('button[data-category]').forEach((button) => {
    const active = button.dataset.category === "all";
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  renderListings();
}

document.addEventListener("click", async (event) => {
  const categoryButton = event.target.closest("button[data-category]");
  if (categoryButton) {
    state.category = categoryButton.dataset.category;
    $$('button[data-category]').forEach((button) => {
      const active = button === categoryButton;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    renderListings();
    return;
  }

  const tab = event.target.closest("[data-account-tab]");
  if (tab) {
    state.accountTab = tab.dataset.accountTab;
    renderAccountTab();
    if (state.accountTab === "reports") await loadAdminReports();
    if (state.accountTab === "metrics") await loadAdminMetrics();
    return;
  }

  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "auth") openAuth(button.dataset.authMode || "login");
  else if (action === "toggle-auth") openAuth($("#auth-dialog").dataset.mode === "register" ? "login" : "register", $("#auth-dialog").dataset.afterAuth || "");
  else if (action === "list") openListingForm();
  else if (action === "account") openAccount();
  else if (action === "close-dialog") button.closest("dialog")?.close();
  else if (action === "request") openRequestForm(button.dataset.listingId);
  else if (action === "report") openReportForm(button.dataset.listingId);
  else if (action === "reset-filters") resetFilters();
  else if (action === "logout") await logout();
  else if (action === "delete-account") openDeleteAccount();
  else if (action === "manage-billing") await manageBilling();
  else if (action === "update-request") await updateRequest(button.dataset.requestId, button.dataset.value);
  else if (action === "update-report") await updateAdminReport(button.dataset.requestId, button.dataset.value);
  else if (action === "archive-listing") await archiveListing(button.dataset.listingId);
  else if (action === "open-messages") await openMessages(button.dataset.requestId);
  else if (action === "upgrade") await upgradePlan();
  else if (action === "menu") {
    const nav = $("#primary-nav");
    const isOpen = nav.classList.toggle("is-open");
    button.setAttribute("aria-expanded", String(isOpen));
  }
});

$("#search-input").addEventListener("input", (event) => {
  state.search = event.currentTarget.value.trim();
  renderListings();
});

$("#area-input").addEventListener("input", (event) => {
  state.area = event.currentTarget.value.trim();
  renderListings();
});

$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitAuth(event.currentTarget);
});

$("#listing-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitListing(event.currentTarget);
});

$("#request-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitRequest(event.currentTarget);
});

$("#report-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitReport(event.currentTarget);
});

$("#message-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitMessage(event.currentTarget);
});

$("#delete-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitAccountDeletion(event.currentTarget);
});

$("#year").textContent = String(new Date().getFullYear());
await Promise.all([loadListings(), refreshSession(), loadBillingAvailability()]);
void recordTrafficVisit();
const billingResult = new URLSearchParams(window.location.search).get("billing");
if (billingResult) {
  const cleaned = new URL(window.location.href);
  cleaned.searchParams.delete("billing");
  window.history.replaceState(null, "", `${cleaned.pathname}${cleaned.hash}`);
  if (billingResult === "complete") {
    toast("Checkout complete. Confirming your Host Pro plan…");
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      await refreshSession();
      if (state.user?.plan === "pro") {
        toast("Host Pro is active. Thanks for keeping the shelf useful.");
        break;
      }
    }
  } else if (billingResult === "cancelled") {
    toast("Checkout was cancelled. Nothing was charged.");
  }
}
