-- ============================================================
--  SCREENING — миграции (запускать после 01_schema.sql)
--  Добавляет новые поля: is_admin, preview_file
-- ============================================================

-- Поле is_admin для пользователей
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

-- Поле preview_file для видео (имя файла превью-картинки)
ALTER TABLE videos
  ADD COLUMN IF NOT EXISTS preview_file VARCHAR(256);

-- Сделать первого пользователя администратором (опционально)
-- UPDATE users SET is_admin = true
-- WHERE email = 'alex@screening.ru';
