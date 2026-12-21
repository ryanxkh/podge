CREATE TABLE IF NOT EXISTS podge_artifacts (
  owner_key text NOT NULL,
  id text NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  updated_at timestamptz NOT NULL,
  document jsonb NOT NULL CHECK (jsonb_typeof(document) = 'object'),
  PRIMARY KEY (owner_key, id)
);

CREATE INDEX IF NOT EXISTS podge_artifacts_recent
  ON podge_artifacts (owner_key, updated_at DESC, id DESC);

-- A receipt points at a revision, never a transcript or a copy of an old offer.
CREATE TABLE IF NOT EXISTS podge_plan_writes (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_key text NOT NULL,
  message_key text NOT NULL,
  input_key text NOT NULL,
  prior_key text NOT NULL,
  id text NOT NULL,
  revision bigint NOT NULL CHECK (revision > 0),
  CONSTRAINT podge_plan_writes_message UNIQUE (owner_key, message_key)
);

CREATE INDEX IF NOT EXISTS podge_plan_writes_latest ON podge_plan_writes (owner_key, seq);
