

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE report_reasons (
    code        VARCHAR(32)  PRIMARY KEY,
    label_ru    VARCHAR(128) NOT NULL
);


CREATE TABLE categories (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(64)  NOT NULL,
    slug        VARCHAR(64)  NOT NULL UNIQUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);


CREATE TABLE users (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(128) NOT NULL,
    email           VARCHAR(256) NOT NULL UNIQUE,
    password_hash   VARCHAR(256) NOT NULL,         -- bcrypt / argon2
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Индекс для быстрого поиска по email при входе
CREATE INDEX idx_users_email ON users (email);

-- Сессии (отдельная таблица — 3НФ: session-данные не зависят от user-атрибутов)
CREATE TABLE sessions (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ  NOT NULL DEFAULT (now() + INTERVAL '30 days'),
    ip_address  INET
);

CREATE INDEX idx_sessions_user_id  ON sessions (user_id);
CREATE INDEX idx_sessions_expires  ON sessions (expires_at);

--  ВИДЕО

CREATE TABLE videos (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id        UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id      UUID         REFERENCES categories(id) ON DELETE SET NULL,
    title            VARCHAR(256) NOT NULL,
    description      TEXT,
    filename         VARCHAR(512) NOT NULL,
    file_size_bytes  BIGINT       NOT NULL CHECK (file_size_bytes > 0),
    format           VARCHAR(8)   NOT NULL CHECK (format IN ('mp4','mov','avi')),
    duration_seconds INTEGER      CHECK (duration_seconds >= 0),
    thumb_class      VARCHAR(32)  NOT NULL DEFAULT 'thumb-dark',
    views_count      INTEGER      NOT NULL DEFAULT 0 CHECK (views_count >= 0),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_videos_author_id   ON videos (author_id);
CREATE INDEX idx_videos_category_id ON videos (category_id);
CREATE INDEX idx_videos_created_at  ON videos (created_at DESC);

-- Полнотекстовый поиск по названию и описанию
CREATE INDEX idx_videos_fts ON videos
    USING GIN (to_tsvector('russian', title || ' ' || COALESCE(description, '')));

--  ЛАЙКИ

CREATE TABLE likes (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    video_id    UUID        NOT NULL REFERENCES videos(id)  ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- 3НФ: один пользователь — один лайк на видео
    UNIQUE (user_id, video_id)
);

CREATE INDEX idx_likes_video_id ON likes (video_id);
CREATE INDEX idx_likes_user_id  ON likes (user_id);

--  ЖАЛОБЫ

CREATE TABLE reports (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID        NOT NULL REFERENCES users(id)           ON DELETE CASCADE,
    video_id    UUID        NOT NULL REFERENCES videos(id)          ON DELETE CASCADE,
    reason_code VARCHAR(32) NOT NULL REFERENCES report_reasons(code) ON DELETE RESTRICT,
    comment     TEXT,
    status      VARCHAR(16) NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','reviewed','dismissed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reports_video_id ON reports (video_id);
CREATE INDEX idx_reports_user_id  ON reports (user_id);
CREATE INDEX idx_reports_status   ON reports (status);

--  ПРОСМОТРЫ

CREATE TABLE video_views (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id        UUID        NOT NULL REFERENCES videos(id)   ON DELETE CASCADE,
    user_id         UUID        REFERENCES users(id)             ON DELETE SET NULL,
    session_id      UUID        REFERENCES sessions(id)          ON DELETE SET NULL,
    watched_seconds INTEGER     NOT NULL DEFAULT 0 CHECK (watched_seconds >= 0),
    viewed_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_video_views_video_id  ON video_views (video_id);
CREATE INDEX idx_video_views_user_id   ON video_views (user_id);
CREATE INDEX idx_video_views_viewed_at ON video_views (viewed_at DESC);

--  ТРИГГЕР: автоматически обновлять updated_at

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_videos_updated_at
    BEFORE UPDATE ON videos
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

--  ТРИГГЕР: автоматически обновлять views_count в videos
--           при добавлении записи в video_views

CREATE OR REPLACE FUNCTION increment_views_count()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE videos
    SET views_count = views_count + 1
    WHERE id = NEW.video_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_increment_views
    AFTER INSERT ON video_views
    FOR EACH ROW EXECUTE FUNCTION increment_views_count();
