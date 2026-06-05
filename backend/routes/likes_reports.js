const likesRouter = require('express').Router();
const reportsRouter = require('express').Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { createNotification } = require('./social');

likesRouter.post('/:videoId', requireAuth, async (req, res) => {
  const videoId = req.params.videoId;

  try {
    const videoResult = await db.query(
      `SELECT v.id, v.author_id, u.name AS author_name, v.title
       FROM videos v
       JOIN users u ON u.id = v.author_id
       WHERE v.id = $1`,
      [videoId]
    );
    if (!videoResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    const likeResult = await db.query(
      'SELECT id FROM likes WHERE user_id = $1 AND video_id = $2',
      [req.user.id, videoId]
    );

    let liked = false;

    if (likeResult.rows.length) {
      await db.query('DELETE FROM likes WHERE user_id = $1 AND video_id = $2', [req.user.id, videoId]);
    } else {
      await db.query(
        'INSERT INTO likes (user_id, video_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [req.user.id, videoId]
      );
      liked = true;

      await createNotification({
        userId: videoResult.rows[0].author_id,
        actorId: req.user.id,
        videoId,
        type: 'like',
        text: req.user.name + ' поставил лайк вашему видео',
      });
    }

    const countResult = await db.query(
      'SELECT COUNT(*)::int AS n FROM likes WHERE video_id = $1',
      [videoId]
    );

    res.json({ ok: true, liked, likesCount: countResult.rows[0].n });
  } catch (e) {
    console.error('POST /likes:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

reportsRouter.get('/reasons', async (req, res) => {
  try {
    const result = await db.query('SELECT code, label_ru FROM report_reasons ORDER BY code');
    res.json({ ok: true, reasons: result.rows });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

reportsRouter.post('/:videoId', requireAuth, async (req, res) => {
  const videoId = req.params.videoId;
  const { reason_code, comment } = req.body;

  if (!reason_code) {
    return res.status(400).json({ ok: false, msg: 'Укажите причину' });
  }

  try {
    const videoResult = await db.query(
      'SELECT id FROM videos WHERE id = $1',
      [videoId]
    );

    if (!videoResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    const reasonResult = await db.query(
      'SELECT code FROM report_reasons WHERE code = $1',
      [reason_code]
    );

    if (!reasonResult.rows.length) {
      return res.status(400).json({ ok: false, msg: 'Неизвестная причина жалобы' });
    }

    const existingResult = await db.query(
      'SELECT id FROM reports WHERE user_id = $1 AND video_id = $2 AND status = $3',
      [req.user.id, videoId, 'pending']
    );

    if (existingResult.rows.length) {
      return res.status(409).json({ ok: false, msg: 'Жалоба на это видео уже отправлена и ожидает проверки' });
    }

    await db.query(
      `INSERT INTO reports (user_id, video_id, reason_code, comment)
       VALUES ($1, $2, $3, $4)`,
      [req.user.id, videoId, reason_code, comment || null]
    );

    res.json({ ok: true });
  } catch (e) {
    console.error('POST /reports:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

module.exports = { likesRouter, reportsRouter };
