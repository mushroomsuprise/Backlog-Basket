-- Backlog Basket schema.
--
--   users        private: one row per app install, full app state as a backup
--   players      public:  Twitch name, current 3 games + goal progress, stats
--   completions  public:  one row per finished game
--
-- JSON columns hold the same shapes the API returns (see worker/src/index.ts).
-- All times are epoch milliseconds.

CREATE TABLE users (
  uid         TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL UNIQUE,    -- SHA-256 hex of the recovery code (the install's secret)
  state       TEXT NOT NULL,           -- JSON AppData
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE players (
  uid             TEXT PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  twitch_username TEXT NOT NULL,
  twitch_login    TEXT NOT NULL,
  current         TEXT NOT NULL,       -- JSON array, up to 3 entries
  stats           TEXT NOT NULL,       -- JSON object
  updated_at      INTEGER NOT NULL
);
CREATE INDEX players_by_updated ON players (updated_at DESC);
CREATE INDEX players_by_login ON players (twitch_login);

CREATE TABLE completions (
  uid             TEXT NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  game_id         TEXT NOT NULL,
  title           TEXT NOT NULL,
  category        TEXT NOT NULL,
  twitch_username TEXT NOT NULL,
  twitch_login    TEXT NOT NULL,
  goal            TEXT,                -- JSON goal summary or NULL
  added_at        INTEGER NOT NULL,
  completed_at    INTEGER NOT NULL,
  recorded_at     INTEGER NOT NULL,
  PRIMARY KEY (uid, game_id)
);
CREATE INDEX completions_by_time ON completions (completed_at DESC);
CREATE INDEX completions_by_uid_time ON completions (uid, completed_at DESC);
CREATE INDEX completions_by_login_time ON completions (twitch_login, completed_at DESC);
