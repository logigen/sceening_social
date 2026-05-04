require('dotenv').config();

const express = require('express');
const cors    = require('cors');
const path    = require('path');
const fs      = require('fs');

const authRouter    = require('./routes/auth');
const videosRouter  = require('./routes/videos');
const adminRouter   = require('./routes/admin');
const { likesRouter, reportsRouter } = require('./routes/likes_reports');
const socialRouter = require('./routes/social').router;

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? false
    : ['http://localhost:3000', 'http://127.0.0.1:3000', 'null'],
  credentials: true,
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

const PUBLIC_DIR = path.join(__dirname, 'public');
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
} else {
  console.warn('Папка public не найдена.');
}

const PREVIEWS_DIR = process.env.PREVIEWS_DIR || path.join(__dirname, 'previews');
if (!fs.existsSync(PREVIEWS_DIR)) fs.mkdirSync(PREVIEWS_DIR, { recursive: true });
app.use('/previews', express.static(PREVIEWS_DIR));

app.use('/api/auth',    authRouter);
app.use('/api/videos',  videosRouter);
app.use('/api/likes',   likesRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/admin',   adminRouter);
app.use('/api/social',  socialRouter);

app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE')
    return res.status(400).json({ ok: false, msg: 'Файл слишком большой. Максимум 500 МБ' });
  if (err.message && err.message.includes('Формат'))
    return res.status(400).json({ ok: false, msg: err.message });
  console.error('Unhandled error:', err.message);
  res.status(500).json({ ok: false, msg: 'Внутренняя ошибка сервера' });
});

app.get('*', (req, res) => {
  const indexPath = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexPath)) res.sendFile(indexPath);
  else res.status(404).send('Фронтенд не найден. Поместите HTML-файлы в папку public/');
});

app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
  console.log(`    Режим: ${process.env.NODE_ENV || 'development'}`);
});
