# Deploy

## What changed for hosting

- Added `docker-compose.prod.yml` for production deployment.
- Production DB init does **not** load demo seed data.
- Added `.env.production.example` with placeholder secrets.
- Added `sql/90_cleanup_hosting.sql` to clear demo/test content from an existing database before launch.

## 1. Create production env

```bash
cp .env.production.example .env.production
```

Fill in real values in `.env.production`.

For your domain you can also start from:

```bash
cp .env.production.3a1ipa.fun.example .env.production
```

## 2. If you already have a local/demo database

Use this only if you want to clean existing test content before going live:

```bash
docker compose exec db psql -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-screening}" -f /sql/90_cleanup_hosting.sql
```

## 3. Start production stack

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml up --build -d
```

## 4. Nginx for 3a1ipa.fun

Use [nginx/3a1ipa.fun.conf](/Users/daniilnosonov/Documents/screening_social/nginx/3a1ipa.fun.conf:1) and copy it to your server:

```bash
sudo cp nginx/3a1ipa.fun.conf /etc/nginx/sites-available/3a1ipa.fun.conf
sudo ln -s /etc/nginx/sites-available/3a1ipa.fun.conf /etc/nginx/sites-enabled/3a1ipa.fun.conf
sudo nginx -t
sudo systemctl reload nginx
```

## 5. Open the site

```text
http://3a1ipa.fun
```

`www.3a1ipa.fun` will redirect to `3a1ipa.fun`.

## 6. Recommended next step

Issue HTTPS with Certbot after Nginx is working:

```bash
sudo certbot --nginx -d 3a1ipa.fun -d www.3a1ipa.fun
```

## 7. If you deploy through SSH + git

Use [SSH_DEPLOY.md](/Users/daniilnosonov/Documents/screening_social/SSH_DEPLOY.md:1).
