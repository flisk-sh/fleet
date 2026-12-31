-- fleet storage on D1. Never a provider key, never a provider's access token.
CREATE TABLE IF NOT EXISTS fleet_keys (
  hash TEXT PRIMARY KEY,        -- SHA-256 of the fleet key
  id TEXT NOT NULL,             -- first 12 characters of the hash, shown and used to revoke
  login TEXT NOT NULL,          -- GitHub login
  name TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  created TEXT,
  last_used TEXT,
  scope TEXT NOT NULL DEFAULT 'full'   -- 'full' or 'read' (read-only: list pods, read files)
  -- On a database made before scope existed, run once: ALTER TABLE fleet_keys ADD COLUMN scope TEXT NOT NULL DEFAULT 'full';
);
CREATE INDEX IF NOT EXISTS fleet_keys_login ON fleet_keys (login);

CREATE TABLE IF NOT EXISTS fleet_pods (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL,
  ref TEXT,                     -- pod id cut at the first "~"; null for a failed start
  provider TEXT,
  cpu INTEGER, ram REAL, price REAL,
  started TEXT NOT NULL,
  stopped TEXT, gone TEXT,
  moved_from TEXT NOT NULL DEFAULT '[]',   -- JSON list of providers that failed first
  failed_start TEXT                        -- JSON list of {provider, error} when every provider failed
);
CREATE INDEX IF NOT EXISTS fleet_pods_login_started ON fleet_pods (login, started);
CREATE INDEX IF NOT EXISTS fleet_pods_login_ref ON fleet_pods (login, ref);

-- Usage log: one row per pod call (start, run, stop), from the API, MCP or Try a pod.
CREATE TABLE IF NOT EXISTS fleet_calls (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,           -- start, run or stop
  provider TEXT,
  ref TEXT,                     -- pod id cut at the first "~"
  status INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  error TEXT,
  detail TEXT,                  -- run: the first 200 characters of the command, secrets hidden (src/redact.js); write and read: the file path
  exit_code INTEGER             -- run only
  -- On a database made before detail existed, run once:
  --   ALTER TABLE fleet_calls ADD COLUMN detail TEXT; ALTER TABLE fleet_calls ADD COLUMN exit_code INTEGER;
);
CREATE INDEX IF NOT EXISTS fleet_calls_login_at ON fleet_calls (login, at);
CREATE INDEX IF NOT EXISTS fleet_calls_login_ref ON fleet_calls (login, ref, n);
-- /podlytics sums the last 30 days over every account. Without this index that query scans the whole table on every visit.
-- On a live database run once: CREATE INDEX IF NOT EXISTS fleet_calls_at ON fleet_calls (at, provider, kind, status, ms);
CREATE INDEX IF NOT EXISTS fleet_calls_at ON fleet_calls (at, provider, kind, status, ms);

-- The usage log kept secrets that were part of a command. src/clean-calls.js hides them in the old rows, from the first to the last.
CREATE TABLE IF NOT EXISTS fleet_cleanups (
  name TEXT PRIMARY KEY,
  at_n INTEGER NOT NULL,   -- the last row of fleet_calls that is done
  until TEXT NOT NULL      -- goes on until this time, for rows written while the Worker was being replaced
);

-- Each account's own limits, set in the cabinet. Missing row = the defaults.
CREATE TABLE IF NOT EXISTS fleet_limits (
  login TEXT PRIMARY KEY,
  pods_per_day INTEGER NOT NULL,
  max_cpu INTEGER NOT NULL,
  max_ram REAL NOT NULL,
  lifetime_min INTEGER NOT NULL,
  updated TEXT NOT NULL
);

-- Provider keys a user connected in the cabinet, encrypted with PROVIDER_KEYS_SECRET (src/vault.js). Never in plain text.
CREATE TABLE IF NOT EXISTS fleet_provider_keys (
  login TEXT NOT NULL,
  provider TEXT NOT NULL,
  sealed TEXT NOT NULL,          -- base64(iv || AES-GCM ciphertext)
  hint TEXT NOT NULL,            -- last 4 characters, to tell keys apart
  created TEXT NOT NULL,
  PRIMARY KEY (login, provider)
);

-- The provider a person's pods start on by default (picked in the cabinet). Empty means fleet picks the cheapest connected one.
CREATE TABLE IF NOT EXISTS fleet_prefs (
  login TEXT PRIMARY KEY,
  default_provider TEXT NOT NULL,
  updated TEXT NOT NULL
);

-- What a person allowed an agent (docs/adr/agent-access.md): one click makes a grant. Only hashes of its secrets are kept.
CREATE TABLE IF NOT EXISTS fleet_grants (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL,           -- who approved, and whose provider account pays
  github_id INTEGER NOT NULL,
  request_hash TEXT NOT NULL UNIQUE, -- the link that was approved or denied; each works once
  token_hash TEXT,               -- the grant token; NULL until the agent collected it
  name TEXT NOT NULL,            -- what the agent calls itself: never checked
  state TEXT NOT NULL,           -- approved, denied or ended
  usd_day_micro INTEGER NOT NULL,-- the most it may cost a day, in millionths of a dollar
  created TEXT NOT NULL,
  ends TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS fleet_grants_token ON fleet_grants (token_hash);
CREATE INDEX IF NOT EXISTS fleet_grants_login ON fleet_grants (login, created);
CREATE TABLE IF NOT EXISTS fleet_agent_keys (
  hash TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  grant_id TEXT NOT NULL,
  login TEXT NOT NULL,
  name TEXT NOT NULL,
  created TEXT NOT NULL,
  expires TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS fleet_agent_keys_grant ON fleet_agent_keys (grant_id, created);
CREATE INDEX IF NOT EXISTS fleet_agent_keys_login ON fleet_agent_keys (login);
-- One row for each pod an agent started. The cost of its whole life is taken first and lowered when it stops.
CREATE TABLE IF NOT EXISTS fleet_agent_starts (
  id TEXT PRIMARY KEY,
  grant_id TEXT NOT NULL,
  key_id TEXT NOT NULL,
  login TEXT NOT NULL,
  ref TEXT,                      -- pod id cut at the first "~"; NULL while it starts or when the start failed
  provider TEXT NOT NULL,
  cost_micro INTEGER NOT NULL,
  started TEXT NOT NULL,
  ends TEXT NOT NULL,
  stopped TEXT
);
CREATE INDEX IF NOT EXISTS fleet_agent_starts_grant ON fleet_agent_starts (grant_id, started);
CREATE INDEX IF NOT EXISTS fleet_agent_starts_ref ON fleet_agent_starts (grant_id, ref);
CREATE INDEX IF NOT EXISTS fleet_agent_starts_login ON fleet_agent_starts (login);

-- Service JWTs (by jti) already used for a call that is not a read, so a copied one is refused. A row goes once the token has expired.
CREATE TABLE IF NOT EXISTS fleet_service_tokens (
  jti TEXT PRIMARY KEY,
  exp INTEGER NOT NULL           -- unix seconds
);
CREATE INDEX IF NOT EXISTS fleet_service_tokens_exp ON fleet_service_tokens (exp);

-- Which GitHub account a login name belongs to (connectors ADR 0136): a name can pass to someone else, the numeric id cannot.
CREATE TABLE IF NOT EXISTS fleet_people (
  login TEXT PRIMARY KEY,
  github_id INTEGER,            -- NULL: not known (not asked yet, no such account, or the name was reused)
  checked TEXT                  -- when GitHub was asked; NULL = still to fill
);
CREATE INDEX IF NOT EXISTS fleet_people_to_fill ON fleet_people (login) WHERE github_id IS NULL AND checked IS NULL;

-- Which Flisk project a computer was started for, for the person's usage numbers (src/usage.js).
CREATE TABLE IF NOT EXISTS fleet_pod_projects (
  login TEXT NOT NULL,
  ref TEXT NOT NULL,
  project TEXT NOT NULL,
  PRIMARY KEY (login, ref)
);
