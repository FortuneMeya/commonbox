PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 2 AND 40),
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN ('free', 'pro')),
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  stripe_event_created INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 500),
  category TEXT NOT NULL CHECK(category IN ('tools', 'outdoors', 'home', 'hosting', 'creative', 'other')),
  condition TEXT NOT NULL CHECK(condition IN ('great', 'good', 'well-loved')),
  area TEXT NOT NULL CHECK(length(area) BETWEEN 2 AND 40),
  state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active', 'reserved', 'archived')),
  reservation_request_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE borrow_requests (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  borrower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL CHECK(length(message) BETWEEN 10 AND 800),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'declined', 'cancelled', 'returned')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK(borrower_id <> owner_id)
);

CREATE UNIQUE INDEX one_pending_request_per_borrower_item
  ON borrow_requests(listing_id, borrower_id) WHERE status = 'pending';

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES borrow_requests(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 2 AND 1000),
  created_at INTEGER NOT NULL
);

CREATE TABLE billing_events (
  event_id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  processed_at INTEGER NOT NULL
);

CREATE INDEX sessions_by_user ON sessions(user_id);
CREATE INDEX sessions_by_expiry ON sessions(expires_at);
CREATE INDEX listings_by_state_category_area ON listings(state, category, area);
CREATE INDEX listings_by_owner ON listings(owner_id, state);
CREATE INDEX requests_by_owner_status ON borrow_requests(owner_id, status, created_at DESC);
CREATE INDEX requests_by_borrower_status ON borrow_requests(borrower_id, status, created_at DESC);
CREATE INDEX messages_by_request_created ON messages(request_id, created_at);
