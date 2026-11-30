/**
 * Schema step 26: model and effort by risk. checks and check_limit_hits gain the tier of the finding
 * when the check started, null for older rows. An escalated check names the check it repeats and the
 * proposal it re-checks, at most one check repeats another one. checks gains why sieb cancelled a
 * check. check_settings gains the escalation pair.
 */
export const MIGRATION_26 = `
  ALTER TABLE checks ADD COLUMN tier TEXT CHECK (tier IS NULL OR length(tier) BETWEEN 1 AND 40);
  ALTER TABLE checks ADD COLUMN escalated_from INTEGER
    CHECK (escalated_from IS NULL OR escalated_from < id);
  ALTER TABLE checks ADD COLUMN escalated_proposal_id INTEGER
    CHECK ((escalated_proposal_id IS NULL) = (escalated_from IS NULL));
  ALTER TABLE checks ADD COLUMN cancel_reason TEXT
    CHECK (cancel_reason IS NULL OR (state = 'cancelled' AND length(cancel_reason) BETWEEN 1 AND 500));

  CREATE UNIQUE INDEX checks_escalated_from ON checks (escalated_from)
    WHERE escalated_from IS NOT NULL;

  ALTER TABLE check_limit_hits ADD COLUMN tier TEXT
    CHECK (tier IS NULL OR length(tier) BETWEEN 1 AND 40);
  ALTER TABLE check_limit_hits ADD COLUMN escalated_from INTEGER;

  ALTER TABLE check_settings ADD COLUMN escalation_enabled INTEGER NOT NULL DEFAULT 1
    CHECK (escalation_enabled IN (0, 1));
  ALTER TABLE check_settings ADD COLUMN escalation_model TEXT NOT NULL DEFAULT 'opus'
    CHECK (length(escalation_model) BETWEEN 1 AND 64);
  ALTER TABLE check_settings ADD COLUMN escalation_effort TEXT NOT NULL DEFAULT 'high'
    CHECK (length(escalation_effort) BETWEEN 1 AND 20);
`
