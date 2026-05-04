const router = require('express').Router();
const db = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');

async function createNotification(data) {
  if (!data.userId || !data.actorId || data.userId === data.actorId) {
    return;
  }

  await db.query(
    `INSERT INTO notifications (user_id, actor_id, video_id, comment_id, type, text)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      data.userId,
      data.actorId,
      data.videoId || null,
      data.commentId || null,
      data.type,
      data.text,
    ]
  );
}

router.get('/subscriptions/:userId/status', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT 1
       FROM subscriptions
       WHERE follower_id = $1 AND following_id = $2`,
      [req.user.id, req.params.userId]
    );

    res.json({ ok: true, subscribed: result.rows.length > 0 });
  } catch (e) {
    console.error('GET /social/subscriptions/:userId/status:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/subscriptions/:userId/toggle', requireAuth, async (req, res) => {
  const followingId = req.params.userId;

  if (followingId === req.user.id) {
    return res.status(400).json({ ok: false, msg: 'Нельзя подписаться на себя' });
  }

  try {
    const userResult = await db.query(
      'SELECT id, name FROM users WHERE id = $1',
      [followingId]
    );

    if (!userResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Пользователь не найден' });
    }

    const existingResult = await db.query(
      `SELECT id
       FROM subscriptions
       WHERE follower_id = $1 AND following_id = $2`,
      [req.user.id, followingId]
    );

    let subscribed = false;

    if (existingResult.rows.length) {
      await db.query(
        'DELETE FROM subscriptions WHERE follower_id = $1 AND following_id = $2',
        [req.user.id, followingId]
      );
    } else {
      await db.query(
        `INSERT INTO subscriptions (follower_id, following_id)
         VALUES ($1, $2)`,
        [req.user.id, followingId]
      );
      subscribed = true;

      await createNotification({
        userId: followingId,
        actorId: req.user.id,
        type: 'follow',
        text: req.user.name + ' подписался на вас',
      });
    }

    const countResult = await db.query(
      `SELECT COUNT(*)::int AS n
       FROM subscriptions
       WHERE following_id = $1`,
      [followingId]
    );

    res.json({
      ok: true,
      subscribed,
      followersCount: countResult.rows[0].n,
    });
  } catch (e) {
    console.error('POST /social/subscriptions/:userId/toggle:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/comments/:videoId', optionalAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT c.id, c.body, c.created_at, c.updated_at,
              c.user_id, u.name AS user_name
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.video_id = $1
       ORDER BY c.created_at DESC`,
      [req.params.videoId]
    );

    const comments = result.rows.map((row) => {
      return {
        ...row,
        canDelete: req.user
          ? (req.user.id === row.user_id || req.user.is_admin)
          : false,
      };
    });

    res.json({ ok: true, comments });
  } catch (e) {
    console.error('GET /social/comments/:videoId:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/comments/:videoId', requireAuth, async (req, res) => {
  const body = (req.body.body || '').trim();

  if (!body) {
    return res.status(400).json({ ok: false, msg: 'Введите текст комментария' });
  }

  try {
    const videoResult = await db.query(
      `SELECT v.id, v.author_id, v.title, u.name AS author_name
       FROM videos v
       JOIN users u ON u.id = v.author_id
       WHERE v.id = $1`,
      [req.params.videoId]
    );

    if (!videoResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Видео не найдено' });
    }

    const insertResult = await db.query(
      `INSERT INTO comments (video_id, user_id, body)
       VALUES ($1, $2, $3)
       RETURNING id, body, created_at, updated_at`,
      [req.params.videoId, req.user.id, body]
    );

    const comment = insertResult.rows[0];
    const video = videoResult.rows[0];

    await createNotification({
      userId: video.author_id,
      actorId: req.user.id,
      videoId: video.id,
      commentId: comment.id,
      type: 'comment',
      text: req.user.name + ' оставил комментарий к вашему видео',
    });

    res.status(201).json({
      ok: true,
      comment: {
        ...comment,
        user_id: req.user.id,
        user_name: req.user.name,
        canDelete: true,
      },
    });
  } catch (e) {
    console.error('POST /social/comments/:videoId:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.delete('/comments/item/:commentId', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT id, user_id
       FROM comments
       WHERE id = $1`,
      [req.params.commentId]
    );

    if (!result.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Комментарий не найден' });
    }

    if (result.rows[0].user_id !== req.user.id && !req.user.is_admin) {
      return res.status(403).json({ ok: false, msg: 'Нет прав на удаление' });
    }

    await db.query('DELETE FROM comments WHERE id = $1', [req.params.commentId]);
    res.json({ ok: true });
  } catch (e) {
    console.error('DELETE /social/comments/item/:commentId:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/notifications', requireAuth, async (req, res) => {
  try {
    const result = await db.query(
      `SELECT n.id, n.type, n.text, n.is_read, n.created_at,
              n.video_id, n.comment_id,
              u.name AS actor_name
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 30`,
      [req.user.id]
    );

    res.json({ ok: true, notifications: result.rows });
  } catch (e) {
    console.error('GET /social/notifications:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req, res) => {
  try {
    await db.query(
      `UPDATE notifications
       SET is_read = true
       WHERE user_id = $1`,
      [req.user.id]
    );

    res.json({ ok: true });
  } catch (e) {
    console.error('POST /social/notifications/read-all:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

module.exports = { router, createNotification };
