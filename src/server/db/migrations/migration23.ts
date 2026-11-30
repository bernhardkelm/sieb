/**
 * Schema step 23: Auto-check settings. check_settings holds one row with the version of each group
 * and who decides the WebFetch hosts, check_model_choices one row per tier with a set model or
 * effort, check_web_hosts the disabled built-in and the own hosts, the own ones with whether somebody
 * confirmed them while private access was on, check_settings_changes the append-only change log. check_host_lists keeps each distinct host list checks ran with once, by
 * its hash. checks gains the settings a check ran with and the hash of its host list.
 */
export const MIGRATION_23 = `
  CREATE TABLE check_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    models_version INTEGER NOT NULL DEFAULT 0 CHECK (models_version >= 0),
    hosts_version INTEGER NOT NULL DEFAULT 0 CHECK (hosts_version >= 0),
    hosts_source TEXT NOT NULL DEFAULT 'worker' CHECK (hosts_source IN ('sieb', 'worker'))
  ) STRICT;

  INSERT INTO check_settings (id) VALUES (1);

  CREATE TABLE check_model_choices (
    tier TEXT PRIMARY KEY CHECK (length(tier) BETWEEN 1 AND 40),
    model TEXT CHECK (model IS NULL OR length(model) BETWEEN 1 AND 64),
    effort TEXT CHECK (effort IS NULL OR length(effort) BETWEEN 1 AND 20)
  ) STRICT;

  CREATE TABLE check_web_hosts (
    kind TEXT NOT NULL CHECK (kind IN ('own', 'disabled')),
    host TEXT NOT NULL CHECK (length(host) BETWEEN 1 AND 253),
    added_by TEXT NOT NULL CHECK (length(added_by) > 0),
    added_at TEXT NOT NULL,
    private_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (private_confirmed IN (0, 1)),
    PRIMARY KEY (kind, host)
  ) STRICT;

  CREATE TABLE check_settings_changes (
    id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id > 0),
    changed_at TEXT NOT NULL,
    changed_by TEXT NOT NULL CHECK (length(changed_by) > 0),
    kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
    subject TEXT,
    old_value TEXT,
    new_value TEXT
  ) STRICT;

  CREATE TRIGGER check_settings_changes_no_update BEFORE UPDATE ON check_settings_changes
  BEGIN
    SELECT RAISE(ABORT, 'check_settings_changes is append-only');
  END;
  CREATE TRIGGER check_settings_changes_no_delete BEFORE DELETE ON check_settings_changes
  BEGIN
    SELECT RAISE(ABORT, 'check_settings_changes is append-only');
  END;

  -- INSERT OR REPLACE deletes the old row without firing the delete trigger
  CREATE TRIGGER check_settings_changes_no_replace BEFORE INSERT ON check_settings_changes
    WHEN EXISTS (SELECT 1 FROM check_settings_changes WHERE id = NEW.id)
  BEGIN
    SELECT RAISE(ABORT, 'check_settings_changes is append-only');
  END;

  CREATE TABLE check_host_lists (
    hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
    list TEXT NOT NULL CHECK (json_valid(list) AND json_type(list) = 'object')
  ) STRICT;

  ALTER TABLE checks ADD COLUMN run_settings TEXT
    CHECK (run_settings IS NULL OR (json_valid(run_settings) AND json_type(run_settings) = 'object'));
  ALTER TABLE checks ADD COLUMN host_list_hash TEXT
    CHECK (host_list_hash IS NULL OR length(host_list_hash) = 64);

  CREATE INDEX checks_host_list ON checks (host_list_hash) WHERE host_list_hash IS NOT NULL;
`
