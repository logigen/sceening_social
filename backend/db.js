const { Pool } = require('pg');
require('dotenv').config();

function env(name, fallbackName, defaultValue) {
  if (process.env[name] !== undefined && process.env[name] !== '') {
    return process.env[name];
  }
  if (fallbackName && process.env[fallbackName] !== undefined && process.env[fallbackName] !== '') {
    return process.env[fallbackName];
  }
  return defaultValue;
}

const dbHost = env('DB_HOST', 'POSTGRES_HOST', 'localhost');
const dbPort = parseInt(env('DB_PORT', 'POSTGRES_PORT', '5432'), 10);
const dbName = env('DB_NAME', 'POSTGRES_DB', 'screening');
const dbUser = env('DB_USER', 'POSTGRES_USER', 'postgres');
const dbPassword = env('DB_PASSWORD', 'POSTGRES_PASSWORD', '');

const pool = new Pool({
  host: dbHost,
  port: dbPort,
  database: dbName,
  user: dbUser,
  password: dbPassword,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.query('SELECT 1')
  .then(() => {
    console.log(`PostgreSQL подключён: ${dbName}@${dbHost}:${dbPort}`);
  })
  .catch((err) => {
    console.error(
      `Не удалось подключиться к PostgreSQL (${dbHost}:${dbPort}/${dbName}):`,
      err.message || err.code || err
    );
    console.error('    Сервер продолжит работу, но запросы к БД будут возвращать ошибку, пока база не станет доступна.');
  });

pool.query_ = pool.query.bind(pool);

module.exports = pool;
