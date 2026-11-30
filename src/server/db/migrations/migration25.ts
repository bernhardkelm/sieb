/**
 * Schema step 25: check_limit_hits gains the settings the stopped run ran with, so the usage split
 * by effort covers it. The check itself loses them when it goes back into the queue.
 */
export const MIGRATION_25 = `
  ALTER TABLE check_limit_hits ADD COLUMN run_settings TEXT
    CHECK (run_settings IS NULL OR (json_valid(run_settings) AND json_type(run_settings) = 'object'));
`
