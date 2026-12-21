CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY,
  code_hash TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  max_calls INTEGER NOT NULL CHECK(max_calls BETWEEN 1 AND 50),
  expires_at INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  invite_id TEXT NOT NULL REFERENCES invites(id),
  image_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'reserved',
  input_tokens INTEGER,
  output_tokens INTEGER
);
CREATE INDEX IF NOT EXISTS attempt_time ON attempts(created_at);
CREATE INDEX IF NOT EXISTS attempt_invite ON attempts(invite_id, created_at);
CREATE INDEX IF NOT EXISTS attempt_image ON attempts(invite_id, image_hash, created_at);
