-- Borrower loan requests (separate from loans so pending/rejected never hit money totals).

DO $$ BEGIN
  CREATE TYPE loan_request_status AS ENUM (
    'pending',
    'accepted',
    'approved',
    'rejected',
    'withdrawn'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS loan_requests (
  id SERIAL PRIMARY KEY,
  workspace_owner_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  requester_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES loan_groups(id) ON DELETE SET NULL,
  borrower_id INTEGER REFERENCES borrowers(id) ON DELETE SET NULL,
  status loan_request_status NOT NULL DEFAULT 'pending',
  loan_name TEXT NOT NULL,
  type loan_type NOT NULL,
  due_date TIMESTAMPTZ NOT NULL,
  free_lot_sqm INTEGER,
  notes TEXT,
  requested_amount DECIMAL(15, 2) NOT NULL,
  proposed_interest_type interest_type NOT NULL DEFAULT 'rate',
  proposed_interest_rate DECIMAL(15, 2) NOT NULL DEFAULT '0',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  payload_version INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  decided_by_user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  funds_acknowledged_at TIMESTAMPTZ,
  funds_disputed_at TIMESTAMPTZ,
  decision_reason TEXT,
  approval_changes JSONB,
  approved_loan_id INTEGER UNIQUE REFERENCES loans(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT loan_requests_amount_positive CHECK (requested_amount > 0),
  CONSTRAINT loan_requests_approved_requires_loan CHECK (
    status <> 'approved'
    OR (approved_loan_id IS NOT NULL AND decided_at IS NOT NULL)
  ),
  CONSTRAINT loan_requests_rejected_requires_decided CHECK (
    status <> 'rejected' OR decided_at IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS loan_requests_workspace_status_idx
  ON loan_requests (workspace_owner_user_id, status);

CREATE INDEX IF NOT EXISTS loan_requests_requester_status_idx
  ON loan_requests (requester_user_id, status);

CREATE INDEX IF NOT EXISTS loan_requests_group_status_idx
  ON loan_requests (group_id, status);
