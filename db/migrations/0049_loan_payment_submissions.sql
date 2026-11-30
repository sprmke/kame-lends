-- Borrower payment submissions (not money until owner confirms).

DO $$ BEGIN
  CREATE TYPE payment_submission_status AS ENUM (
    'pending',
    'confirmed',
    'rejected',
    'withdrawn'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS loan_payment_submissions (
  id SERIAL PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  submitted_by_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  borrower_id INTEGER REFERENCES borrowers(id) ON DELETE SET NULL,
  status payment_submission_status NOT NULL DEFAULT 'pending',
  amount DECIMAL(15, 2) NOT NULL,
  paid_date TIMESTAMPTZ NOT NULL,
  paid_to_payment_method_id INTEGER REFERENCES payment_methods(id) ON DELETE SET NULL,
  paid_to_label TEXT,
  reference_number TEXT,
  purpose TEXT NOT NULL DEFAULT 'next_due',
  interest_period_id INTEGER REFERENCES interest_periods(id) ON DELETE SET NULL,
  notes TEXT,
  receipts JSONB NOT NULL DEFAULT '[]'::jsonb,
  receipt_extracted_data JSONB,
  outstanding_at_submit DECIMAL(15, 2) NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  decided_by_user_id TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  decision_reason TEXT,
  confirmed_amount DECIMAL(15, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT loan_payment_submissions_amount_positive CHECK (amount > 0),
  CONSTRAINT loan_payment_submissions_rejected_requires_decided CHECK (
    status <> 'rejected' OR decided_at IS NOT NULL
  ),
  CONSTRAINT loan_payment_submissions_confirmed_requires_decided CHECK (
    status <> 'confirmed' OR decided_at IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS loan_payment_submissions_loan_status_idx
  ON loan_payment_submissions (loan_id, status);

CREATE INDEX IF NOT EXISTS loan_payment_submissions_submitter_status_idx
  ON loan_payment_submissions (submitted_by_user_id, status);

ALTER TABLE received_payments
  ADD COLUMN IF NOT EXISTS source_submission_id INTEGER
    REFERENCES loan_payment_submissions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS received_payments_source_submission_id_idx
  ON received_payments (source_submission_id);
