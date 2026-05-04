ALTER TABLE users
  ADD COLUMN IF NOT EXISTS telegram_user_id BIGINT,
  ADD COLUMN IF NOT EXISTS telegram_chat_id BIGINT,
  ADD COLUMN IF NOT EXISTS telegram_username VARCHAR(255),
  ADD COLUMN IF NOT EXISTS telegram_first_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS telegram_last_name VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_telegram_user_id
  ON users (telegram_user_id)
  WHERE telegram_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_telegram_chat_id
  ON users (telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS telegram_auth_requests (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    code              VARCHAR(32) NOT NULL UNIQUE,
    status            VARCHAR(16) NOT NULL DEFAULT 'pending'
                                  CHECK (status IN ('pending', 'approved', 'completed', 'expired')),
    user_id           UUID        REFERENCES users(id) ON DELETE SET NULL,
    session_id        UUID        REFERENCES sessions(id) ON DELETE SET NULL,
    telegram_user_id  BIGINT,
    telegram_chat_id  BIGINT,
    telegram_username VARCHAR(255),
    approved_at       TIMESTAMPTZ,
    completed_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at        TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_telegram_auth_requests_status
  ON telegram_auth_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_telegram_auth_requests_expires
  ON telegram_auth_requests (expires_at);
