-- Agent access: a user's own scoped, revocable API tokens and an audit row per write.
-- Only the SHA-256 hash of a token is stored.
CREATE TABLE IF NOT EXISTS agent_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL,
  token_hash text NOT NULL,
  token_prefix text NOT NULL,
  scopes text NOT NULL,
  expires_at timestamptz NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_tokens_scopes_check CHECK (scopes IN ('read', 'read write'))
);

CREATE UNIQUE INDEX IF NOT EXISTS agent_tokens_token_hash_unique
  ON agent_tokens (token_hash);

CREATE INDEX IF NOT EXISTS agent_tokens_user_id_idx
  ON agent_tokens (user_id);

-- Path only, never a query string or body. status stays NULL if the request died midway.
CREATE TABLE IF NOT EXISTS agent_write_events (
  id serial PRIMARY KEY,
  token_id uuid NOT NULL REFERENCES agent_tokens(id) ON DELETE CASCADE,
  operation text NOT NULL,
  path text NOT NULL,
  status integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS agent_write_events_token_created_idx
  ON agent_write_events (token_id, created_at);
