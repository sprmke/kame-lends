-- Shared preference: email/push for loan requests and payment submissions to review.

ALTER TABLE user_email_preferences
  ADD COLUMN IF NOT EXISTS notify_review_items BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE user_push_preferences
  ADD COLUMN IF NOT EXISTS notify_review_items BOOLEAN NOT NULL DEFAULT TRUE;
