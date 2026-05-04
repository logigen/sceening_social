# Локальный запуск

## 1. Поднять только базу данных

```bash
cd /Users/daniilnosonov/Documents/screening_social
bash start-db.sh
```

База поднимется отдельно в Docker на `localhost:5434`.

Если база уже была создана раньше, отдельно примени миграции:

```bash
cd /Users/daniilnosonov/Documents/screening_social
bash apply-db-updates.sh
```

## 2. Запустить backend

```bash
cd /Users/daniilnosonov/Documents/screening_social/backend
npm install
npm run dev
```

Backend стартует на `http://localhost:3000`.

## 3. Запустить Python-бота

```bash
cd /Users/daniilnosonov/Documents/screening_social
python3 -m venv .venv
source .venv/bin/activate
pip install -r notifier/requirements.txt
python notifier/notifier.py
```

## 4. Что прописать для Telegram-бота

В файле [.env](/Users/daniilnosonov/Documents/screening_social/.env:1) укажи:

```env
TELEGRAM_BOT_TOKEN=123456:your_real_bot_token
TELEGRAM_BOT_USERNAME=your_bot_username
TELEGRAM_LOGIN_TTL_MINUTES=10
```

А в [backend/.env](/Users/daniilnosonov/Documents/screening_social/backend/.env:1) укажи:

```env
TELEGRAM_BOT_USERNAME=your_bot_username
TELEGRAM_LOGIN_TTL_MINUTES=10
```

`TELEGRAM_BOT_TOKEN` берётся у `@BotFather`.
`TELEGRAM_BOT_USERNAME` — это имя бота без `@`.

## 5. Если Docker не запущен

Открой Docker Desktop и дождись, пока он полностью стартует, потом снова выполни:

```bash
cd /Users/daniilnosonov/Documents/screening_social
bash start-db.sh
```

## 6. Как понять, что всё работает

- `backend` должен вывести: `Сервер запущен: http://localhost:3000`
- без падения процесса, даже если база стартует чуть позже
- бот должен вывести `Telegram bot mode enabled` или сообщение, что токен не настроен
- сайт должен открываться по адресу `http://localhost:3000`
- в окне входа появится кнопка `Войти через Telegram`
- после команды боту `/start login_КОД` сайт сам завершит вход

## 7. Если хочешь поднять всё целиком в Docker

```bash
cd /Users/daniilnosonov/Documents/screening_social
docker compose up --build
```

Тогда приложение будет доступно на `http://localhost:3010`.

## 8. Для боевого хостинга

Смотри инструкцию в [DEPLOY.md](/Users/daniilnosonov/Documents/screening_social/DEPLOY.md:1).
