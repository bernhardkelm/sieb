/**
 * Schema step 28: several checks run at once, so the index that allowed one running check is gone.
 * checks gains the number of its current or last run, which starts at the limit returns the worker
 * of a run in flight reports, how often a stopped or lost worker put it back into the queue, and the
 * token of the last run returned that way, whose id is not handed out again. check_limit_hits marks
 * a hit that repeats the limit of an earlier one. deleted_check_totals counts the worker returns of
 * the checks the retention deleted, so the counter of /metrics never falls.
 */
export const MIGRATION_28 = `
  DROP INDEX checks_single_running;

  ALTER TABLE checks ADD COLUMN attempt INTEGER NOT NULL DEFAULT 0 CHECK (attempt >= 0);
  ALTER TABLE checks ADD COLUMN worker_returns INTEGER NOT NULL DEFAULT 0
    CHECK (worker_returns >= 0);
  ALTER TABLE checks ADD COLUMN returned_token_id INTEGER;

  UPDATE checks SET attempt = limit_returns WHERE limit_returns > 0;

  ALTER TABLE check_limit_hits ADD COLUMN echo INTEGER NOT NULL DEFAULT 0 CHECK (echo IN (0, 1));

  ALTER TABLE deleted_check_totals ADD COLUMN worker_returns INTEGER NOT NULL DEFAULT 0
    CHECK (worker_returns >= 0);
`
