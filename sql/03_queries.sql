
--  AUTH: РЕГИСТРАЦИЯ И ВХОД

-- Регистрация нового пользователя
-- (password_hash передаётся из приложения уже хешированным)
INSERT INTO users (name, email, password_hash)
VALUES ($1, $2, $3)
RETURNING id, name, email, created_at;

-- Поиск пользователя по email для входа
SELECT id, name, email, password_hash
FROM users
WHERE email = $1;

-- Создание сессии после успешного входа
INSERT INTO sessions (user_id, ip_address)
VALUES ($1, $2::INET)
RETURNING id, expires_at;

-- Проверка активной сессии (используется при каждом запросе)
SELECT s.id, s.user_id, s.expires_at,
       u.name, u.email
FROM sessions s
JOIN users u ON u.id = s.user_id
WHERE s.id = $1
  AND s.expires_at > now();

-- Удаление сессии при выходе
DELETE FROM sessions WHERE id = $1;

-- Удаление просроченных сессий (запускать по расписанию / cron)
DELETE FROM sessions WHERE expires_at < now();

--  VIDEOS: ЗАГРУЗКА И ПРОСМОТР

-- Загрузка нового видео
INSERT INTO videos (author_id, category_id, title, description,
                    filename, file_size_bytes, format,
                    duration_seconds, thumb_class)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id, title, created_at;

-- Список всех видео для главной страницы
-- (последние 12, с именем автора и категорией)
SELECT
    v.id,
    v.title,
    v.description,
    v.duration_seconds,
    v.thumb_class,
    v.views_count,
    v.created_at,
    u.name        AS author_name,
    c.name        AS category_name,
    COUNT(l.id)   AS likes_count
FROM videos v
JOIN  users      u ON u.id = v.author_id
LEFT JOIN categories c ON c.id = v.category_id
LEFT JOIN likes      l ON l.video_id = v.id
GROUP BY v.id, u.name, c.name
ORDER BY v.created_at DESC
LIMIT 12;

-- Одно видео по ID (страница просмотра)
SELECT
    v.id,
    v.title,
    v.description,
    v.filename,
    v.format,
    v.duration_seconds,
    v.thumb_class,
    v.views_count,
    v.created_at,
    u.id          AS author_id,
    u.name        AS author_name,
    c.name        AS category_name,
    COUNT(l.id)   AS likes_count
FROM videos v
JOIN  users      u ON u.id = v.author_id
LEFT JOIN categories c ON c.id = v.category_id
LEFT JOIN likes      l ON l.video_id = v.id
WHERE v.id = $1
GROUP BY v.id, u.id, u.name, c.name;

-- Поиск видео по тексту (полнотекстовый, русский)
SELECT
    v.id,
    v.title,
    v.thumb_class,
    v.views_count,
    v.created_at,
    u.name AS author_name,
    ts_rank(
        to_tsvector('russian', v.title || ' ' || COALESCE(v.description,'')),
        plainto_tsquery('russian', $1)
    ) AS rank
FROM videos v
JOIN users u ON u.id = v.author_id
WHERE to_tsvector('russian', v.title || ' ' || COALESCE(v.description,''))
      @@ plainto_tsquery('russian', $1)
ORDER BY rank DESC, v.created_at DESC
LIMIT 20;

-- Все видео с сортировкой (для страницы Browse)
-- $1 = 'date' | 'views' | 'title'
SELECT
    v.id,
    v.title,
    v.duration_seconds,
    v.thumb_class,
    v.views_count,
    v.created_at,
    u.name AS author_name
FROM videos v
JOIN users u ON u.id = v.author_id
ORDER BY
    CASE WHEN $1 = 'views' THEN v.views_count  END DESC,
    CASE WHEN $1 = 'title' THEN v.title         END ASC,
    v.created_at DESC;

-- Обновление метаданных видео (только автор может редактировать)
UPDATE videos
SET title       = COALESCE($1, title),
    description = COALESCE($2, description),
    category_id = COALESCE($3, category_id)
WHERE id = $4
  AND author_id = $5
RETURNING id, title, updated_at;

-- Удаление видео (только автор)
DELETE FROM videos
WHERE id = $1 AND author_id = $2;

-- Похожие видео (та же категория, исключая текущее)
SELECT
    v.id,
    v.title,
    v.thumb_class,
    v.duration_seconds,
    v.views_count,
    u.name AS author_name
FROM videos v
JOIN users u ON u.id = v.author_id
WHERE v.category_id = (SELECT category_id FROM videos WHERE id = $1)
  AND v.id <> $1
ORDER BY v.created_at DESC
LIMIT 6;

-- ============================================================
--  ПРОСМОТРЫ
-- ============================================================

-- Записать просмотр ($3 = user_id может быть NULL для анонимов)
INSERT INTO video_views (video_id, user_id, session_id, watched_seconds)
VALUES ($1, $2, $3, $4);
-- Триггер trg_increment_views автоматически обновит views_count

-- История просмотров пользователя
SELECT
    v.id,
    v.title,
    v.thumb_class,
    vv.watched_seconds,
    vv.viewed_at
FROM video_views vv
JOIN videos v ON v.id = vv.video_id
WHERE vv.user_id = $1
ORDER BY vv.viewed_at DESC
LIMIT 20;

-- ============================================================
--  ЛАЙКИ
-- ============================================================

-- Поставить лайк (INSERT OR IGNORE при повторном нажатии)
INSERT INTO likes (user_id, video_id)
VALUES ($1, $2)
ON CONFLICT (user_id, video_id) DO NOTHING
RETURNING id;

-- Убрать лайк
DELETE FROM likes
WHERE user_id = $1 AND video_id = $2
RETURNING id;

-- Проверить: поставил ли пользователь лайк на конкретное видео
SELECT EXISTS (
    SELECT 1 FROM likes
    WHERE user_id = $1 AND video_id = $2
) AS is_liked;

-- Количество лайков у видео
SELECT COUNT(*) AS likes_count
FROM likes
WHERE video_id = $1;

-- ============================================================
--  ЖАЛОБЫ
-- ============================================================

-- Список причин для выпадающего списка
SELECT code, label_ru FROM report_reasons ORDER BY code;

-- Отправить жалобу
INSERT INTO reports (user_id, video_id, reason_code, comment)
VALUES ($1, $2, $3, $4)
RETURNING id, created_at;

-- Список жалоб для модератора
SELECT
    r.id,
    r.status,
    r.created_at,
    r.comment,
    rr.label_ru     AS reason,
    u.name          AS reporter_name,
    v.title         AS video_title
FROM reports r
JOIN report_reasons rr ON rr.code  = r.reason_code
JOIN users          u  ON u.id     = r.user_id
JOIN videos         v  ON v.id     = r.video_id
WHERE r.status = 'pending'
ORDER BY r.created_at ASC;

-- Изменить статус жалобы (модератор)
UPDATE reports
SET status = $1
WHERE id = $2
RETURNING id, status;

-- ============================================================
--  СТАТИСТИКА (для будущей страницы Stats)
-- ============================================================

-- Общая статистика платформы
SELECT
    (SELECT COUNT(*) FROM users)   AS total_users,
    (SELECT COUNT(*) FROM videos)  AS total_videos,
    (SELECT SUM(views_count) FROM videos) AS total_views,
    (SELECT COUNT(*) FROM likes)   AS total_likes;

-- Топ-5 видео по просмотрам
SELECT
    v.id,
    v.title,
    v.views_count,
    u.name AS author_name
FROM videos v
JOIN users u ON u.id = v.author_id
ORDER BY v.views_count DESC
LIMIT 5;

-- Топ-5 авторов по суммарным просмотрам
SELECT
    u.id,
    u.name,
    COUNT(v.id)        AS video_count,
    SUM(v.views_count) AS total_views
FROM users u
JOIN videos v ON v.author_id = u.id
GROUP BY u.id, u.name
ORDER BY total_views DESC
LIMIT 5;

-- Динамика загрузок по дням (последние 30 дней)
SELECT
    DATE(created_at)  AS day,
    COUNT(*)          AS videos_uploaded
FROM videos
WHERE created_at >= now() - INTERVAL '30 days'
GROUP BY DATE(created_at)
ORDER BY day DESC;

-- Среднее время просмотра по видео
SELECT
    v.title,
    v.duration_seconds,
    ROUND(AVG(vv.watched_seconds))  AS avg_watched,
    ROUND(
        AVG(vv.watched_seconds) * 100.0 / NULLIF(v.duration_seconds, 0), 1
    )                               AS retention_pct
FROM video_views vv
JOIN videos v ON v.id = vv.video_id
GROUP BY v.id, v.title, v.duration_seconds
ORDER BY retention_pct DESC NULLS LAST;
