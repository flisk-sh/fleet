-- Every login that already has rows, so the Worker can ask GitHub for each one's id (src/people.js). Runs once.
CREATE TABLE IF NOT EXISTS fleet_people (
  login TEXT PRIMARY KEY,
  github_id INTEGER,            -- NULL: not known (not asked yet, no such account, or the name was reused)
  checked TEXT                  -- when GitHub was asked; NULL = still to fill
);
CREATE INDEX IF NOT EXISTS fleet_people_to_fill ON fleet_people (login) WHERE github_id IS NULL AND checked IS NULL;
INSERT OR IGNORE INTO fleet_people (login) SELECT login FROM fleet_keys;
INSERT OR IGNORE INTO fleet_people (login) SELECT login FROM fleet_pods;
INSERT OR IGNORE INTO fleet_people (login) SELECT login FROM fleet_calls;
INSERT OR IGNORE INTO fleet_people (login) SELECT login FROM fleet_limits;
INSERT OR IGNORE INTO fleet_people (login) SELECT login FROM fleet_provider_keys;
INSERT OR IGNORE INTO fleet_people (login) SELECT login FROM fleet_prefs;
