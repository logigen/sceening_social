CREATE TABLE IF NOT EXISTS subscriptions (
    id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    follower_id   UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id  UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (follower_id, following_id),
    CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_follower_id ON subscriptions (follower_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_following_id ON subscriptions (following_id);

CREATE TABLE IF NOT EXISTS comments (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id    UUID        NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body        TEXT        NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (char_length(trim(body)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_comments_video_id ON comments (video_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_user_id ON comments (user_id);

CREATE TABLE IF NOT EXISTS notifications (
    id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_id              UUID        REFERENCES users(id) ON DELETE CASCADE,
    video_id              UUID        REFERENCES videos(id) ON DELETE CASCADE,
    comment_id            UUID        REFERENCES comments(id) ON DELETE CASCADE,
    type                  VARCHAR(16) NOT NULL CHECK (type IN ('like', 'follow', 'comment')),
    text                  TEXT        NOT NULL,
    is_read               BOOLEAN     NOT NULL DEFAULT false,
    delivered_to_python   BOOLEAN     NOT NULL DEFAULT false,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications (user_id, is_read);

DROP TRIGGER IF EXISTS trg_comments_updated_at ON comments;

CREATE TRIGGER trg_comments_updated_at
    BEFORE UPDATE ON comments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
