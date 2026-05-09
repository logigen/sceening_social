const router = require('express').Router();
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth } = require('../middleware/auth');
const { validateDisplayName } = require('../utils/moderation');

const TELEGRAM_LOGIN_TTL_MINUTES = parseInt(process.env.TELEGRAM_LOGIN_TTL_MINUTES || '10', 10);

function buildTelegramCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

function buildTelegramLink(code) {
  const username = process.env.TELEGRAM_BOT_USERNAME;
  if (!username) return null;
  return `https://t.me/${username}?start=login_${code}`;
}

function serializeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    is_admin: user.is_admin,
    telegram_username: user.telegram_username || null,
  };
}

router.post('/register', async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ ok: false, msg: 'Заполните все поля' });
  }

  if (password.length < 6) {
    return res.status(400).json({ ok: false, msg: 'Пароль минимум 6 символов' });
  }

  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRe.test(email)) {
    return res.status(400).json({ ok: false, msg: 'Некорректный email' });
  }

  const checkedName = validateDisplayName(name);
  if (!checkedName.ok) {
    return res.status(400).json({ ok: false, msg: checkedName.msg });
  }

  try {
    const exists = await db.query('SELECT id FROM users WHERE email = $1', [email.trim().toLowerCase()]);
    if (exists.rows.length) {
      return res.status(409).json({ ok: false, msg: 'Email уже зарегистрирован' });
    }

    const hash = await bcrypt.hash(password, 12);

    const userResult = await db.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email, created_at`,
      [checkedName.value, email.trim().toLowerCase(), hash]
    );

    const user = userResult.rows[0];

    const sessionResult = await db.query(
      `INSERT INTO sessions (user_id, ip_address)
       VALUES ($1, $2)
       RETURNING id, expires_at`,
      [user.id, req.ip]
    );

    res.status(201).json({
      ok: true,
      token: sessionResult.rows[0].id,
      expiresAt: sessionResult.rows[0].expires_at,
      user: { id: user.id, name: user.name, email: user.email, telegram_username: null },
    });
  } catch (e) {
    console.error('register:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ ok: false, msg: 'Введите email и пароль' });
  }

  try {
    const result = await db.query(
      'SELECT id, name, email, password_hash, is_admin FROM users WHERE email = $1',
      [email.trim().toLowerCase()]
    );

    if (!result.rows.length) {
      return res.status(401).json({ ok: false, msg: 'Неверный email или пароль' });
    }

    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);

    if (!match) {
      return res.status(401).json({ ok: false, msg: 'Неверный email или пароль' });
    }

    await db.query(
      'DELETE FROM sessions WHERE user_id = $1 AND expires_at < now()',
      [user.id]
    );

    const sessionResult = await db.query(
      `INSERT INTO sessions (user_id, ip_address)
       VALUES ($1, $2)
       RETURNING id, expires_at`,
      [user.id, req.ip]
    );

    res.json({
      ok: true,
      token: sessionResult.rows[0].id,
      expiresAt: sessionResult.rows[0].expires_at,
      user: serializeUser(user),
    });
  } catch (e) {
    console.error('login:', e.message);
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.post('/logout', requireAuth, async (req, res) => {
  try {
    await db.query('DELETE FROM sessions WHERE id = $1', [req.sessionId]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, msg: 'Ошибка сервера' });
  }
});

router.get('/me', requireAuth, (req, res) => {
  res.json({
    ok: true,
    user: serializeUser(req.user),
  });
});

router.post('/telegram/start', async (req, res) => {
  if (!process.env.TELEGRAM_BOT_USERNAME) {
    return res.status(503).json({
      ok: false,
      msg: 'Telegram-бот не настроен. Укажите TELEGRAM_BOT_USERNAME и TELEGRAM_BOT_TOKEN.',
    });
  }

  try {
    await db.query(
      `UPDATE telegram_auth_requests
       SET status = 'expired'
       WHERE status = 'pending' AND expires_at <= now()`
    );

    let requestResult = null;
    for (let i = 0; i < 5; i += 1) {
      const code = buildTelegramCode();
      try {
        requestResult = await db.query(
          `INSERT INTO telegram_auth_requests (code, expires_at)
           VALUES ($1, now() + ($2::text || ' minutes')::interval)
           RETURNING id, code, expires_at`,
          [code, String(TELEGRAM_LOGIN_TTL_MINUTES)]
        );
        break;
      } catch (e) {
        if (e.code !== '23505') throw e;
      }
    }

    if (!requestResult) {
      throw new Error('Не удалось создать Telegram-код входа');
    }

    const request = requestResult.rows[0];
    res.json({
      ok: true,
      requestId: request.id,
      code: request.code,
      botUsername: process.env.TELEGRAM_BOT_USERNAME,
      botLink: buildTelegramLink(request.code),
      expiresAt: request.expires_at,
    });
  } catch (e) {
    console.error('POST /auth/telegram/start:', e.message);
    res.status(500).json({ ok: false, msg: 'Не удалось подготовить вход через Telegram' });
  }
});

router.get('/telegram/status/:requestId', async (req, res) => {
  try {
    const requestResult = await db.query(
      `SELECT tar.id, tar.code, tar.status AS auth_status, tar.user_id, tar.session_id,
              tar.expires_at, tar.completed_at,
              u.id AS linked_user_id, u.name, u.email, u.is_admin, u.telegram_username,
              s.expires_at AS session_expires_at
       FROM telegram_auth_requests tar
       LEFT JOIN users u ON u.id = tar.user_id
       LEFT JOIN sessions s ON s.id = tar.session_id
       WHERE tar.id = $1`,
      [req.params.requestId]
    );

    if (!requestResult.rows.length) {
      return res.status(404).json({ ok: false, msg: 'Запрос Telegram-входа не найден' });
    }

    const request = requestResult.rows[0];

    if (request.auth_status === 'pending' && new Date(request.expires_at).getTime() <= Date.now()) {
      await db.query(
        `UPDATE telegram_auth_requests
         SET status = 'expired'
         WHERE id = $1 AND status = 'pending'`,
        [request.id]
      );

      return res.json({ ok: true, authStatus: 'expired', expiresAt: request.expires_at });
    }

    if (request.auth_status === 'pending') {
      return res.json({ ok: true, authStatus: 'pending', code: request.code, expiresAt: request.expires_at });
    }

    if (request.auth_status === 'expired') {
      return res.json({ ok: true, authStatus: 'expired', expiresAt: request.expires_at });
    }

    if (!request.user_id) {
      return res.status(500).json({ ok: false, msg: 'Telegram-вход подтверждён без пользователя' });
    }

    let sessionId = request.session_id;
    let sessionExpiresAt = request.session_expires_at;

    if (!sessionId) {
      const sessionResult = await db.query(
        `INSERT INTO sessions (user_id, ip_address)
         VALUES ($1, $2)
         RETURNING id, expires_at`,
        [request.user_id, req.ip]
      );

      sessionId = sessionResult.rows[0].id;
      sessionExpiresAt = sessionResult.rows[0].expires_at;

      await db.query(
        `UPDATE telegram_auth_requests
         SET status = 'completed', session_id = $1, completed_at = now()
         WHERE id = $2`,
        [sessionId, request.id]
      );
    }

    res.json({
      ok: true,
      authStatus: 'completed',
      token: sessionId,
      expiresAt: sessionExpiresAt,
      user: serializeUser({
        id: request.linked_user_id,
        name: request.name,
        email: request.email,
        is_admin: request.is_admin,
        telegram_username: request.telegram_username,
      }),
    });
  } catch (e) {
    console.error('GET /auth/telegram/status/:requestId:', e.message);
    res.status(500).json({ ok: false, msg: 'Не удалось завершить вход через Telegram' });
  }
});

module.exports = router;
