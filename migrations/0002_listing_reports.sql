CREATE TABLE listing_reports (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('unsafe', 'inaccurate', 'prohibited', 'other')),
  details TEXT NOT NULL DEFAULT '' CHECK(length(details) <= 500),
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open', 'resolved')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX one_open_report_per_user_listing
  ON listing_reports(listing_id, reporter_id) WHERE state = 'open';
CREATE INDEX reports_by_state_created ON listing_reports(state, created_at DESC);
