CREATE TABLE IF NOT EXISTS peg_state (
  character TEXT PRIMARY KEY,
  online INTEGER NOT NULL,
  area INTEGER,
  level INTEGER,
  class_id INTEGER,
  since TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  last_online_at TEXT
);
CREATE TABLE IF NOT EXISTS peg_history (
  character TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  online INTEGER NOT NULL,
  area INTEGER,
  after_gap INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (character, started_at)
);
