# One Upload Deploy

## Goal

Upload the project folder to the server once, then run one command.

## 1. Upload the folder

Upload the whole `screening_social` folder to the server, for example to:

```text
/home/nosonv565/screening_social
```

## 2. Run one command on the server

```bash
cd /home/nosonv565/screening_social
bash server/deploy-all.sh /home/nosonv565/screening_social
```

## 3. If `.env.production` was just created

Open and fill it:

```bash
nano /home/nosonv565/screening_social/.env.production
```

Then run the same command again:

```bash
cd /home/nosonv565/screening_social
bash server/deploy-all.sh /home/nosonv565/screening_social
```

## 4. Enable HTTPS

```bash
sudo certbot --nginx -d 3a1ipa.fun -d www.3a1ipa.fun
```
