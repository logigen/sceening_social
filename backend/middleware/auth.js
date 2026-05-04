const db = require('../db');

async function requireAuth(req, res, next) {
  const header = req.headers['authorization'] || '';
  const token = header.replace('Bearer ', '').trim();

  if (!token) {
    return res.status(401).json({ ok: false, msg: 'Требуется авторизация' });
  }

  try {
    const result = await db.query(
      `SELECT s.id, s.user_id, s.expires_at, u.name, u.email, u.is_admin, u.telegram_username
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.expires_at > now()`,
      [token]
    );

    if (!result.rows.length) {
      return res.status(401).json({ ok: false, msg: 'Сессия истекла. Войдите снова.' });
    }

    req.user = result.rows[0];
    req.user.id = result.rows[0].user_id;
    req.sessionId = result.rows[0].id;
    next();
  } catch (e) {
    console.error('auth middleware:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
}

async function optionalAuth(req, res, next) {
  const header = req.headers['authorization'] || '';
  const token = header.replace('Bearer ', '').trim();

  req.user = null;
  req.sessionId = null;

  if (!token) {
    return next();
  }

  try {
    const result = await db.query(
      `SELECT s.id, s.user_id, s.expires_at, u.name, u.email, u.is_admin, u.telegram_username
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.expires_at > now()`,
      [token]
    );

    if (result.rows.length) {
      req.user = result.rows[0];
      req.user.id = result.rows[0].user_id;
      req.sessionId = result.rows[0].id;
    }
  } catch (e) {}

  next();
}

module.exports = { requireAuth, optionalAuth };
