CREATE TABLE visitor_daily (
  day TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(day, visitor_hash)
) WITHOUT ROWID;

CREATE INDEX visitor_daily_by_day ON visitor_daily(day);
