CREATE TABLE IF NOT EXISTS shared_groups (
  invite_code TEXT PRIMARY KEY,
  group_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shared_groups_updated_at ON shared_groups(updated_at);
