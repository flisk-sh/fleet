-- The usage log kept secrets that were part of a command. src/clean-calls.js hides them in the old rows, from the first to the last.
CREATE TABLE IF NOT EXISTS fleet_cleanups (
  name TEXT PRIMARY KEY,
  at_n INTEGER NOT NULL,   -- the last row of fleet_calls that is done
  until TEXT NOT NULL      -- goes on until this time, for rows written while the Worker was being replaced
);
INSERT OR IGNORE INTO fleet_cleanups (name, at_n, until) VALUES ('secrets-in-calls', 0, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+1 day'));
