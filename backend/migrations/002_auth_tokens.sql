-- ============================================================
-- FILE: src/db/migrations/002_auth_tokens.sql  (CORRECTED)
-- Purpose: Refresh token storage for JWT-based auth
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- refresh_tokens
--
-- FIX 25: Added ip_address and user_agent columns for audit trail.
--         When a refresh token is issued (login or rotate), we record
--         the IP and user-agent. This allows security teams to detect
--         token theft (token used from a different IP/device).
--
-- FIX 26: Added partial index for token cleanup job.
--         A daily job should DELETE FROM refresh_tokens WHERE
--         expires_at < NOW() - INTERVAL '30 days'
--         The index makes this efficient at scale.
--
-- FIX 27: Added composite unique constraint on (user_id, token_hash).
--         Prevents duplicate token_hash rows per user (defense in depth).
-- ============================================================

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash   TEXT         NOT NULL,
    expires_at   TIMESTAMPTZ  NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    is_revoked   BOOLEAN      NOT NULL DEFAULT FALSE,

    -- FIX 25: Audit columns
    ip_address   INET,        -- Client IP at time of issuance
    user_agent   TEXT,        -- Client user-agent at time of issuance

    -- FIX 27: Prevent duplicate token hashes per user
    CONSTRAINT uq_refresh_tokens_user_hash UNIQUE (user_id, token_hash)
);

-- ── Indexes ──────────────────────────────────────────────────

-- Primary lookup: validate a token by user_id + hash
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_hash
    ON refresh_tokens (user_id, token_hash);

-- Fast lookup of valid tokens for a user
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_valid
    ON refresh_tokens (user_id, is_revoked, expires_at)
    WHERE is_revoked = FALSE;  -- partial index: only indexes live tokens

-- FIX 26: Index to support efficient cleanup of expired tokens
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at
    ON refresh_tokens (expires_at)
    WHERE is_revoked = FALSE;

-- Removed: idx_refresh_tokens_token_hash (standalone) — redundant
-- because the composite idx_refresh_tokens_user_hash covers it.
-- Standalone hash index would only help if querying without user_id,
-- which our code never does (always filters by user_id first).

-- ── Comments ────────────────────────────────────────────────
COMMENT ON TABLE  refresh_tokens                    IS 'Hashed refresh tokens for JWT auth. One row per issued token.';
COMMENT ON COLUMN refresh_tokens.token_hash         IS 'SHA-256 hash of the raw JWT. Raw token is never stored.';
COMMENT ON COLUMN refresh_tokens.is_revoked         IS 'TRUE = revoked. Set on logout, password change, or token rotation.';
COMMENT ON COLUMN refresh_tokens.ip_address         IS 'Client IP at token issuance. Used for anomaly detection.';
COMMENT ON COLUMN refresh_tokens.user_agent         IS 'Client user-agent at token issuance. Used for audit trail.';

-- ── Cleanup function (run via pg_cron or Celery schedule) ───
-- FIX 28: Hard-delete expired+revoked tokens older than 30 days.
-- This keeps the table from growing unbounded.
CREATE OR REPLACE FUNCTION purge_expired_refresh_tokens()
RETURNS INTEGER
LANGUAGE plpgsql AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM refresh_tokens
    WHERE expires_at < NOW() - INTERVAL '30 days';

    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$;

COMMENT ON FUNCTION purge_expired_refresh_tokens() IS
    'Hard-deletes refresh tokens expired more than 30 days ago. Schedule daily.';