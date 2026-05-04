const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '../uploads');
const PREVIEWS_DIR = process.env.PREVIEWS_DIR || path.join(__dirname, '../previews');
const MAX_BYTES = parseInt(process.env.MAX_FILE_SIZE || '524288000');

const ALLOWED_MIME = ['video/mp4', 'video/quicktime', 'video/x-msvideo'];
const ALLOWED_EXT = ['.mp4', '.mov', '.avi'];
const THUMB_CLASSES = ['thumb-purple', 'thumb-green', 'thumb-blue', 'thumb-teal', 'thumb-red', 'thumb-dark'];

[UPLOADS_DIR, PREVIEWS_DIR].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => cb(null, uuidv4() + path.extname(file.originalname).toLowerCase()),
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_BYTES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MIME.includes(file.mimetype) || ALLOWED_EXT.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Формат не поддерживается. Разрешены: mp4, mov, avi'));
    }
  },
});

function savePreview(dataUrl) {
  try {
    const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64, 'base64');
    const fileName = uuidv4() + '.jpg';
    fs.writeFileSync(path.join(PREVIEWS_DIR, fileName), buffer);
    return fileName;
  } catch (e) {
    console.error('savePreview error:', e.message);
    return null;
  }
}

function deletePreview(fileName) {
  if (!fileName) return;

  try {
    fs.unlinkSync(path.join(PREVIEWS_DIR, fileName));
  } catch (e) {}
}

function previewUrl(req, fileName) {
  if (!fileName) return null;
  return req.protocol + '://' + req.get('host') + '/previews/' + fileName;
}

router.get('/file/:filename', (req, res) => {
  const filePath = path.join(UPLOADS_DIR, path.basename(req.params.filename));

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ ok: false, msg: 'Файл не найден' });
  }

  res.sendFile(path.resolve(filePath));
});

router.get('/preview/:filename', (req, res) => {
  const filePath = path.join(PREVIEWS_DIR, path.basename(req.params.filename));

  if (!fs.existsSync(filePath)) {
    return res.status(404).end();
  }

  res.setHeader('Content-Type', 'image/jpeg');
  res.sendFile(path.resolve(filePath));
});

router.get('/', optionalAuth, async (req, res) => {
  const { sort = 'date', q = '', limit = 50, offset = 0 } = req.query;

  try {
    let sql = '';
    let params = [];

    if (q.trim()) {
      sql = `
        SELECT v.id, v.title, v.description, v.duration_seconds,
               v.thumb_class, v.views_count, v.created_at, v.preview_file,
               u.id AS author_id, u.name AS author_name,
               COUNT(l.id)::int AS likes_count
        FROM videos v
        JOIN users u ON u.id = v.author_id
        LEFT JOIN likes l ON l.video_id = v.id
        WHERE to_tsvector('russian', v.title || ' ' || COALESCE(v.description,''))
              @@ plainto_tsquery('russian', $1)
        GROUP BY v.id, u.id, u.name
        ORDER BY v.created_at DESC
        LIMIT $2 OFFSET $3`;
      params = [q.trim(), limit, offset];
    } else {
      const orderBy = sort === 'views'
        ? 'v.views_count DESC'
        : sort === 'title'
          ? 'v.title ASC'
          : 'v.created_at DESC';

      sql = `
        SELECT v.id, v.title, v.description, v.duration_seconds,
               v.thumb_class, v.views_count, v.created_at, v.preview_file,
               u.id AS author_id, u.name AS author_name,
               COUNT(l.id)::int AS likes_count
        FROM videos v
        JOIN users u ON u.id = v.author_id
        LEFT JOIN likes l ON l.video_id = v.id
        GROUP BY v.id, u.id, u.name
        ORDER BY ${orderBy}
        LIMIT $1 OFFSET $2`;
      params = [limit, offset];
    }

    const videosResult = await db.query(sql, params);
    const totalResult = await db.query('SELECT COUNT(*)::int AS n FROM videos');

    const videos = videosResult.rows.map((row) => {
      return { ...row, preview_url: previewUrl(req, row.preview_file) };
    });

    res.json({ ok: true, videos, total: totalResult.rows[0].n });
  } catch (e) {
    console.error('GET /videos:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/', requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ ok: false, msg: 'Файл не выбран' });
  }

  const { title, description, category_id } = req.body;

  if (!title || !title.trim()) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ ok: false, msg: 'Введите название видео' });
  }

  const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
  const format = ['mp4', 'mov', 'avi'].includes(ext) ? ext : 'mp4';
  const thumbIndex = Math.floor(Math.random() * THUMB_CLASSES.length);
  const previewFile = req.body.preview ? savePreview(req.body.preview) : null;

  try {
    const result = await db.query(
      `INSERT INTO videos
        (author_id, category_id, title, description, filename, file_size_bytes, format, thumb_class, preview_file)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, title, thumb_class, preview_file, created_at`,
      [
        req.user.id,
        category_id || null,
        title.trim(),
        description ? description.trim() : null,
        req.file.filename,
        req.file.size,
        format,
        THUMB_CLASSES[thumbIndex],
        previewFile,
      ]
    );

    const video = result.rows[0];
    res.status(201).json({
      ok: true,
      video: { ...video, preview_url: previewUrl(req, video.preview_file) },
    });
  } catch (e) {
    fs.unlink(req.file.path, () => {});
    if (previewFile) deletePreview(previewFile);
    console.error('POST /videos:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/:id', optionalAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT v.id, v.title, v.description, v.filename, v.format,
              v.file_size_bytes, v.duration_seconds, v.thumb_class,
              v.views_count, v.created_at, v.preview_file,
              v.author_id, u.name AS author_name,
              COUNT(l.id)::int AS likes_count
       FROM videos v
       JOIN users u ON u.id = v.author_id
       LEFT JOIN likes l ON l.video_id = v.id
       WHERE v.id = $1
       GROUP BY v.id, u.name, v.author_id`,
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    const video = result.rows[0];
    video.preview_url = previewUrl(req, video.preview_file);

    let isLiked = false;
    if (req.user) {
      const likeCheck = await db.query(
        'SELECT 1 FROM likes WHERE user_id = $1 AND video_id = $2',
        [req.user.id, req.params.id]
      );
      isLiked = likeCheck.rows.length > 0;
    }

    res.json({ ok: true, video: { ...video, isLiked } });
  } catch (e) {
    console.error('GET /videos/:id:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.patch('/:id', requireAuth, async (req, res) => {
  const { title, description } = req.body;

  if (!title || !title.trim()) {
    return res.status(400).json({ ok: false, msg: 'Название не может быть пустым' });
  }

  try {
    const checkResult = await db.query('SELECT author_id FROM videos WHERE id = $1', [req.params.id]);

    if (!checkResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    if (checkResult.rows[0].author_id !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ ok: false, msg: 'Нет прав на редактирование' });
    }

    const result = await db.query(
      `UPDATE videos
       SET title = $1, description = $2, updated_at = now()
       WHERE id = $3
       RETURNING id, title, description, updated_at`,
      [title.trim(), description ? description.trim() : null, req.params.id]
    );

    res.json({ ok: true, video: result.rows[0] });
  } catch (e) {
    console.error('PATCH /videos/:id:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.patch('/:id/preview', requireAuth, async (req, res) => {
  const { preview } = req.body;

  if (!preview) {
    return res.status(400).json({ ok: false, msg: 'Превью не передано' });
  }

  try {
    const checkResult = await db.query(
      'SELECT author_id, preview_file FROM videos WHERE id = $1',
      [req.params.id]
    );

    if (!checkResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    if (checkResult.rows[0].author_id !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ ok: false, msg: 'Нет прав' });
    }

    const newFile = savePreview(preview);
    if (!newFile) {
      return res.status(500).json({ ok: false, msg: 'Ошибка сохранения превью' });
    }

    try {
      await db.query(
        'UPDATE videos SET preview_file = $1, updated_at = now() WHERE id = $2',
        [newFile, req.params.id]
      );
    } catch (err) {
      deletePreview(newFile);
      throw err;
    }

    deletePreview(checkResult.rows[0].preview_file);

    res.json({ ok: true, preview_url: previewUrl(req, newFile) });
  } catch (e) {
    console.error('PATCH /videos/:id/preview:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const checkResult = await db.query(
      'SELECT author_id, filename, preview_file FROM videos WHERE id = $1',
      [req.params.id]
    );

    if (!checkResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    if (checkResult.rows[0].author_id !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ ok: false, msg: 'Нет прав на удаление' });
    }

    await db.query('DELETE FROM videos WHERE id = $1', [req.params.id]);

    const videoFile = path.join(UPLOADS_DIR, checkResult.rows[0].filename);
    if (fs.existsSync(videoFile)) {
      fs.unlink(videoFile, () => {});
    }

    deletePreview(checkResult.rows[0].preview_file);
    res.json({ ok: true });
  } catch (e) {
    console.error('DELETE /videos/:id:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/:id/view', optionalAuth, async (req, res) => {
  try {
    await db.query(
      `INSERT INTO video_views (video_id, user_id, session_id, watched_seconds)
       VALUES ($1, $2, $3, 0)`,
      [req.params.id, req.user ? req.user.id : null, req.sessionId || null]
    );

    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/:id/related', async (req, res) => {
  try {
    let result = await db.query(
      `SELECT v.id, v.title, v.thumb_class, v.duration_seconds,
              v.views_count, v.preview_file, u.name AS author_name
       FROM videos v
       JOIN users u ON u.id = v.author_id
       WHERE v.category_id = (SELECT category_id FROM videos WHERE id = $1)
         AND v.id <> $1
       ORDER BY v.created_at DESC
       LIMIT 6`,
      [req.params.id]
    );

    let rows = result.rows;

    if (!rows.length) {
      result = await db.query(
        `SELECT v.id, v.title, v.thumb_class, v.duration_seconds,
                v.views_count, v.preview_file, u.name AS author_name
         FROM videos v
         JOIN users u ON u.id = v.author_id
         WHERE v.id <> $1
         ORDER BY v.created_at DESC
         LIMIT 6`,
        [req.params.id]
      );
      rows = result.rows;
    }

    const host = req.protocol + '://' + req.get('host') + '/previews/';
    const videos = rows.map((row) => {
      return { ...row, preview_url: row.preview_file ? host + row.preview_file : null };
    });

    res.json({ ok: true, videos });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

module.exports = router;
