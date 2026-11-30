/**
 * Schema step 27: initial model and effort. While nobody saved model settings, stores opus with high
 * effort as default, extra-high effort for KEV and medium effort for Rest, logs it by the system
 * actor and raises the version, so a save based on the settings before it is refused. Saved settings
 * stay as they are, also empty ones.
 */
export const MIGRATION_27 = `
  UPDATE check_settings SET models_version = 1
    WHERE id = 1 AND models_version = 0 AND NOT EXISTS (SELECT 1 FROM check_model_choices);

  -- changes() counts the rows of the statement right before, 0 when the settings were saved
  INSERT INTO check_model_choices (tier, model, effort)
    SELECT choice.column1, choice.column2, choice.column3
    FROM (VALUES ('default', 'opus', 'high'), ('kev', NULL, 'xhigh'), ('rest', NULL, 'medium'))
      AS choice
    WHERE changes() > 0;

  INSERT INTO check_settings_changes (changed_at, changed_by, kind, subject, old_value, new_value)
    SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'sieb', change.column1, change.column2, NULL,
      change.column3
    FROM (VALUES ('model', 'default', 'opus'), ('effort', 'default', 'high'),
      ('effort', 'kev', 'xhigh'), ('effort', 'rest', 'medium')) AS change
    WHERE changes() > 0;
`
