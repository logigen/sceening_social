# Что загружать на сервер

## Загружай эти файлы и папки

- `backend/`
- `docker/`
- `nginx/`
- `notifier/`
- `server/`
- `sql/`
- `.dockerignore`
- `.env.production.3a1ipa.fun.example`
- `.gitignore`
- `DEPLOY.md`
- `SSH_DEPLOY.md`
- `docker-compose.prod.yml`

## Не загружай

- `.env`
- `.env.docker`
- `backend/.env`
- `backend/node_modules`
- `.venv`
- `.vscode`
- `LOCAL_RUN.md`
- `start-db.sh`
- `apply-db-updates.sh`
- `docker-compose.yml`

## Что сделать на сервере

1. Залить файлы в папку проекта, например `/var/www/screening_social`
2. Скопировать env:

```bash
cp .env.production.3a1ipa.fun.example .env.production
```

3. Отредактировать `.env.production`
4. Поднять проект:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d
```

5. Поставить `nginx` конфиг:

```bash
sudo cp nginx/3a1ipa.fun.conf /etc/nginx/sites-available/3a1ipa.fun.conf
sudo ln -s /etc/nginx/sites-available/3a1ipa.fun.conf /etc/nginx/sites-enabled/3a1ipa.fun.conf
sudo nginx -t
sudo systemctl reload nginx
```

## После этого

Сайт будет открываться через:

- `http://3a1ipa.fun`
- `http://www.3a1ipa.fun`
