-- One dedicated database; do not recreate/reset this ledger on deployment.
CREATE TABLE IF NOT EXISTS eattrio_ai_quota (
  provider TEXT PRIMARY KEY CHECK (provider IN ('voice','photo')),
  lifetime_calls INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_calls >= 0),
  lifetime_units INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_units >= 0),
  day_utc TEXT NOT NULL DEFAULT '',
  day_calls INTEGER NOT NULL DEFAULT 0 CHECK (day_calls >= 0)
);
INSERT OR IGNORE INTO eattrio_ai_quota(provider) VALUES ('voice'), ('photo');

-- An independent text row/table avoids replacing the existing voice/photo CHECK
-- constraint or resetting any previously consumed reservations.
CREATE TABLE IF NOT EXISTS eattrio_ai_text_quota (
  provider TEXT PRIMARY KEY CHECK (provider='text'),
  lifetime_calls INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_calls >= 0),
  lifetime_units INTEGER NOT NULL DEFAULT 0 CHECK (lifetime_units >= 0),
  day_utc TEXT NOT NULL DEFAULT '',
  day_calls INTEGER NOT NULL DEFAULT 0 CHECK (day_calls >= 0)
);
INSERT OR IGNORE INTO eattrio_ai_text_quota(provider) VALUES ('text');
