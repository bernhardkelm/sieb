/**
 * Schema step 22: rebuilds checks with AUTOINCREMENT, so the id of a deleted check is never handed
 * out again, proposals and links keep naming the check they mean. Rows, constraints and indexes
 * stay as they are, no table references checks. The sequence starts above every check id a
 * proposal names. deleted_check_totals counts the checks the retention deleted per final state
 * with their summed run time, so the counters of /metrics never fall.
 */
export const MIGRATION_22 = `
  CREATE TABLE checks_next (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    finding_id INTEGER NOT NULL,
    vuln_id TEXT NOT NULL CHECK (length(vuln_id) > 0),
    image_ref TEXT NOT NULL CHECK (length(image_ref) > 0),
    requested_by TEXT NOT NULL CHECK (length(requested_by) > 0),
    state TEXT NOT NULL DEFAULT 'queued'
      CHECK (state IN ('queued', 'running', 'done', 'failed', 'cancelled')),
    phase TEXT CHECK (phase IS NULL OR phase IN ('preparing', 'investigating', 'reporting')),
    created_at TEXT NOT NULL,
    started_at TEXT,
    finished_at TEXT,
    heartbeat_at TEXT,
    token_id INTEGER,
    proposal_id INTEGER,
    error TEXT CHECK (error IS NULL OR length(error) BETWEEN 1 AND 500),
    duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
    usage TEXT CHECK (usage IS NULL OR (json_valid(usage) AND json_type(usage) = 'object')),
    reply TEXT CHECK (reply IS NULL OR length(reply) BETWEEN 1 AND 4000),
    pulled_digest TEXT CHECK (pulled_digest IS NULL OR length(pulled_digest) BETWEEN 1 AND 200),
    pulled_images TEXT CHECK (pulled_images IS NULL OR json_valid(pulled_images)),
    source TEXT CHECK (source IS NULL OR (json_valid(source) AND json_type(source) = 'object')),
    CHECK ((state IN ('queued', 'running')) = (finished_at IS NULL)),
    CHECK (state <> 'queued' OR (started_at IS NULL AND token_id IS NULL)),
    CHECK (state <> 'running' OR (started_at IS NOT NULL AND heartbeat_at IS NOT NULL)),
    CHECK (state NOT IN ('running', 'done') OR started_at IS NOT NULL),
    CHECK (error IS NULL OR state = 'failed')
  ) STRICT;

  INSERT INTO checks_next (id, finding_id, vuln_id, image_ref, requested_by, state, phase,
    created_at, started_at, finished_at, heartbeat_at, token_id, proposal_id, error, duration_ms,
    usage, reply, pulled_digest, pulled_images, source)
  SELECT id, finding_id, vuln_id, image_ref, requested_by, state, phase,
    created_at, started_at, finished_at, heartbeat_at, token_id, proposal_id, error, duration_ms,
    usage, reply, pulled_digest, pulled_images, source
  FROM checks;

  DROP TABLE checks;
  ALTER TABLE checks_next RENAME TO checks;

  DELETE FROM sqlite_sequence WHERE name = 'checks';
  INSERT INTO sqlite_sequence (name, seq)
    SELECT 'checks', MAX(COALESCE((SELECT MAX(id) FROM checks), 0),
      COALESCE((SELECT MAX(check_id) FROM decision_proposals), 0));

  CREATE UNIQUE INDEX checks_open_finding ON checks (finding_id)
    WHERE state IN ('queued', 'running');
  CREATE UNIQUE INDEX checks_single_running ON checks (state) WHERE state = 'running';
  CREATE INDEX checks_open ON checks (state, id) WHERE state IN ('queued', 'running');
  CREATE INDEX checks_finished ON checks (finished_at) WHERE finished_at IS NOT NULL;

  CREATE TABLE deleted_check_totals (
    state TEXT PRIMARY KEY CHECK (state IN ('done', 'failed', 'cancelled')),
    checks INTEGER NOT NULL CHECK (checks >= 0),
    duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
    timed_checks INTEGER NOT NULL CHECK (timed_checks >= 0)
  ) STRICT;
`
