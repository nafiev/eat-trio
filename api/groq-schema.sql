-- Additive isolated ledger; never reset or replace aggregate eattrio_ai_* rows.
-- Apply only after authorization and independent Free/ZDR/account proof.
CREATE TABLE IF NOT EXISTS eattrio_groq_quota (
 id INTEGER PRIMARY KEY CHECK(id=1),
 lifetime_calls INTEGER NOT NULL DEFAULT 0 CHECK(lifetime_calls>=0),
 last_ms INTEGER NOT NULL DEFAULT 0 CHECK(last_ms>=0),
 day_utc TEXT NOT NULL DEFAULT '',
 day_calls INTEGER NOT NULL DEFAULT 0 CHECK(day_calls>=0),
 day_tokens INTEGER NOT NULL DEFAULT 0 CHECK(day_tokens>=0),
 day_audio_seconds INTEGER NOT NULL DEFAULT 0 CHECK(day_audio_seconds>=0)
);
INSERT OR IGNORE INTO eattrio_groq_quota(id) VALUES(1);
