# SSH + Git + Docker

## Первый деплой на сервер

Подключись по SSH:

```bash
ssh root@138.124.52.39
```

Или под своим пользователем:

```bash
ssh YOUR_USER@138.124.52.39
```

## Установи проект на сервер

```bash
sudo mkdir -p /var/www/screening_social
sudo chown -R "$USER":"$USER" /var/www/screening_social
cd /var/www/screening_social
git clone YOUR_GIT_REPO_URL .
```

## Первый запуск

```bash
cd /var/www/screening_social
bash server/first-deploy.sh
```

После этого открой и заполни:

```bash
nano /var/www/screening_social/.env.production
```

Потом снова:

```bash
cd /var/www/screening_social
bash server/first-deploy.sh
```

## Поставить nginx

```bash
cd /var/www/screening_social
bash server/install-nginx.sh
```

## Выпустить HTTPS

```bash
sudo certbot --nginx -d 3a1ipa.fun -d www.3a1ipa.fun
```

## Как обновлять сайт потом

После каждого `git push`:

```bash
ssh YOUR_USER@138.124.52.39
cd /var/www/screening_social
bash server/update.sh
```

## Если нужно очистить демо-данные

```bash
cd /var/www/screening_social
docker compose --env-file .env.production -f docker-compose.prod.yml exec db \
  psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f /sql/90_cleanup_hosting.sql
```
