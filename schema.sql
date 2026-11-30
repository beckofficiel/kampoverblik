CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  opponent TEXT NOT NULL,
  match_date TEXT NOT NULL,
  assignments TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
