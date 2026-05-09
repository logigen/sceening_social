const router = require('express').Router();
const db     = require('../db');
const { requireAuth } = require('../middleware/auth');
const { validateDisplayName } = require('../utils/moderation');

function requireAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin)
    return res.status(403).json({ ok: false, msg: 'Нет прав администратора' });
  next();
}

router.get('/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(`
      SELECT u.id, u.name, u.email, u.is_admin, u.created_at,
             COUNT(v.id)::int AS video_count
      FROM users u
      LEFT JOIN videos v ON v.author_id = u.id
      GROUP BY u.id
      ORDER BY u.created_at DESC`);
    res.json({ ok: true, users: rows });
  } catch(e) {
    console.error('GET /admin/users:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.patch('/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const { is_admin } = req.body;
  try {
    await db.query('UPDATE users SET is_admin = $1 WHERE id = $2', [!!is_admin, req.params.id]);
    res.json({ ok: true });
  } catch(e) {
    console.error('PATCH /admin/users/:id:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.patch('/users/:id/name', requireAuth, requireAdmin, async (req, res) => {
  const checkedName = validateDisplayName(req.body.name);
  if (!checkedName.ok) {
    return res.status(400).json({ ok: false, msg: checkedName.msg });
  }

  try {
    const result = await db.query(
      'UPDATE users SET name = $1, updated_at = now() WHERE id = $2 RETURNING id, name',
      [checkedName.value, req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Пользователь не найден' });
    }

    res.json({ ok: true, user: result.rows[0] });
  } catch (e) {
    console.error('PATCH /admin/users/:id/name:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.delete('/users/:id', requireAuth, requireAdmin, async (req, res) => {
  if (req.params.id === req.user.id) {
    return res.status(400).json({ ok: false, msg: 'Нельзя удалить самого себя' });
  }

  try {
    const result = await db.query(
      'DELETE FROM users WHERE id = $1 RETURNING id',
      [req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Пользователь не найден' });
    }

    res.json({ ok: true });
  } catch (e) {
    console.error('DELETE /admin/users/:id:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/reports', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { rows } = await db.query(`
      SELECT r.id, r.status, r.comment, r.created_at,
             rr.label_ru AS reason,
             u.name  AS reporter_name,
             v.title AS video_title,
             v.id    AS video_id
      FROM reports r
      JOIN report_reasons rr ON rr.code = r.reason_code
      JOIN users u  ON u.id  = r.user_id
      JOIN videos v ON v.id  = r.video_id
      ORDER BY r.created_at DESC`);
    res.json({ ok: true, reports: rows });
  } catch(e) {
    console.error('GET /admin/reports:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.patch('/reports/:id', requireAuth, requireAdmin, async (req, res) => {
  const { status } = req.body;
  if (!['pending','reviewed','dismissed'].includes(status))
    return res.status(400).json({ ok: false, msg: 'Неверный статус' });
  try {
    await db.query('UPDATE reports SET status = $1 WHERE id = $2', [status, req.params.id]);
    res.json({ ok: true });
  } catch(e) {
    console.error('PATCH /admin/reports/:id:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/stats', requireAuth, requireAdmin, async (req, res) => {
  try {
    const totals = await db.query(`
      SELECT
        (SELECT COUNT(*)::int FROM users)  AS total_users,
        (SELECT COUNT(*)::int FROM videos) AS total_videos,
        (SELECT COALESCE(SUM(views_count),0)::int FROM videos) AS total_views,
        (SELECT COUNT(*)::int FROM likes)  AS total_likes`);

    const topVids = await db.query(`
      SELECT v.id, v.title, v.views_count, u.name AS author_name
      FROM videos v JOIN users u ON u.id = v.author_id
      ORDER BY v.views_count DESC LIMIT 5`);

    res.json({ ok: true, stats: { ...totals.rows[0], top_videos: topVids.rows } });
  } catch(e) {
    console.error('GET /admin/stats:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

module.exports = router;
