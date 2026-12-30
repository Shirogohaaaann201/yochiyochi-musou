CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  max_combo INTEGER NOT NULL DEFAULT 0,
  best_rank INTEGER NOT NULL DEFAULT 0,
  shogo TEXT NOT NULL DEFAULT '',
  kills INTEGER NOT NULL DEFAULT 0,
  day_jst TEXT NOT NULL,
  client_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_scores_all ON scores (score DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_scores_day ON scores (day_jst, score DESC, id ASC);
CREATE INDEX IF NOT EXISTS idx_scores_rate ON scores (client_hash, created_at);
