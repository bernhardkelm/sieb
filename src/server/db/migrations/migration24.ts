/**
 * Schema step 24: Claude limits. check_limit_hits keeps one row per reported limit with the check it
 * stopped, the reset time Claude named, the end of the pause, the token of the stopped run, whose id
 * is not handed out again while the row names it, and what that run used. A row whose paused_until is
 * ahead and that nobody resumed is the pause in force. deleted_limit_totals counts the hits the
 * retention deleted, so the counter of /metrics never falls. checks gains how often a limit put it
 * back into the queue.
 */
export const MIGRATION_24 = `
  CREATE TABLE check_limit_hits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hit_at TEXT NOT NULL,
    check_id INTEGER NOT NULL,
    limit_kind TEXT NOT NULL CHECK (length(limit_kind) BETWEEN 1 AND 40),
    resets_at TEXT,
    paused_until TEXT NOT NULL,
    streak INTEGER NOT NULL CHECK (streak >= 0),
    requeued INTEGER NOT NULL CHECK (requeued IN (0, 1)),
    started_at TEXT,
    token_id INTEGER,
    duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
    usage TEXT CHECK (usage IS NULL OR (json_valid(usage) AND json_type(usage) = 'object')),
    resumed_at TEXT,
    resumed_by TEXT,
    CHECK ((resumed_at IS NULL) = (resumed_by IS NULL))
  ) STRICT;

  CREATE INDEX check_limit_hits_at ON check_limit_hits (hit_at);
  CREATE INDEX check_limit_hits_pause ON check_limit_hits (paused_until) WHERE resumed_at IS NULL;

  CREATE TABLE deleted_limit_totals (
    limit_kind TEXT PRIMARY KEY CHECK (length(limit_kind) BETWEEN 1 AND 40),
    hits INTEGER NOT NULL CHECK (hits >= 0)
  ) STRICT;

  ALTER TABLE checks ADD COLUMN limit_returns INTEGER NOT NULL DEFAULT 0
    CHECK (limit_returns >= 0);
`
