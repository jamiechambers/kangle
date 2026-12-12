CREATE TABLE IF NOT EXISTS names (
  grp TEXT NOT NULL, name_key TEXT NOT NULL, name TEXT NOT NULL,
  token_hash TEXT NOT NULL, created INTEGER NOT NULL,
  PRIMARY KEY (grp, name_key)
);
CREATE INDEX IF NOT EXISTS names_token ON names (grp, token_hash);
CREATE TABLE IF NOT EXISTS scores (
  grp TEXT NOT NULL, puzzle INTEGER NOT NULL, name_key TEXT NOT NULL,
  hops INTEGER NOT NULL, letters INTEGER NOT NULL, words TEXT NOT NULL, ts INTEGER NOT NULL,
  PRIMARY KEY (grp, puzzle, name_key)
);
CREATE TABLE IF NOT EXISTS groups (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, creator_hash TEXT NOT NULL, created INTEGER NOT NULL
);
