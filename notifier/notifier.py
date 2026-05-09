import os
import time
from datetime import datetime, timezone
from pathlib import Path

import psycopg2
import requests
from psycopg2.extras import RealDictCursor


PLACEHOLDER_PASSWORD_HASH = "$2b$12$KIXk7XOiG1PRQKmPIzABDOQk5Q.sADPiAb4C5OFJtyHd3DK9kGrhy"
BANNED_PARTS = [
    "хуй", "хуи", "хуе", "хую", "хер", "пизд", "еба", "ебл", "ебу", "еб",
    "бля", "бляд", "сук", "муд", "гандон", "шлюх", "долбо", "уеб", "нах",
    "fuck", "shit", "bitch", "dick", "cunt",
]


def load_env_file():
    base_dir = Path(__file__).resolve().parent.parent
    candidates = [
        base_dir / ".env",
        base_dir / "backend" / ".env",
        base_dir / ".env.docker",
    ]

    env_path = next((path for path in candidates if path.exists()), None)
    if env_path is None:
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue

        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env_file()


DB_CONFIG = {
    "host": os.getenv("DB_HOST") or os.getenv("POSTGRES_HOST") or "localhost",
    "port": int(os.getenv("DB_PORT") or os.getenv("POSTGRES_PORT") or "5432"),
    "dbname": os.getenv("DB_NAME") or os.getenv("POSTGRES_DB") or "screening",
    "user": os.getenv("DB_USER") or os.getenv("POSTGRES_USER") or "postgres",
    "password": os.getenv("DB_PASSWORD") or os.getenv("POSTGRES_PASSWORD") or "",
}

POLL_SECONDS = int(os.getenv("NOTIFIER_POLL_SECONDS", "5"))
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_BOT_USERNAME = os.getenv("TELEGRAM_BOT_USERNAME", "").strip()

telegram_offset = 0


def connect():
    return psycopg2.connect(**DB_CONFIG)


def telegram_api(method, payload=None, timeout=30):
    if not TELEGRAM_BOT_TOKEN:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is not configured")

    response = requests.post(
        f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/{method}",
        json=payload or {},
        timeout=timeout,
    )
    response.raise_for_status()
    data = response.json()
    if not data.get("ok"):
        raise RuntimeError(str(data))
    return data["result"]


def send_telegram_message(chat_id, text):
    telegram_api(
        "sendMessage",
        {
            "chat_id": chat_id,
            "text": text,
        },
        timeout=20,
    )


def fetch_updates():
    global telegram_offset
    result = telegram_api(
        "getUpdates",
        {
            "offset": telegram_offset,
            "timeout": 20,
            "allowed_updates": ["message"],
        },
        timeout=25,
    )

    if result:
        telegram_offset = result[-1]["update_id"] + 1
    return result


def format_display_name(telegram_user):
    first_name = (telegram_user.get("first_name") or "").strip()
    last_name = (telegram_user.get("last_name") or "").strip()
    username = (telegram_user.get("username") or "").strip()
    full_name = " ".join(part for part in [first_name, last_name] if part).strip()
    return full_name or username or f"Telegram User {telegram_user['id']}"


def normalize_text(value):
    return "".join(ch for ch in str(value or "").lower().replace("ё", "е") if ch.isalnum())


def contains_profanity(value):
    normalized = normalize_text(value)
    return any(part in normalized for part in BANNED_PARTS)


def sanitize_display_name(value, fallback_label):
    candidate = " ".join(str(value or "").strip().split())
    if len(candidate) < 2 or len(candidate) > 50 or contains_profanity(candidate):
        return fallback_label
    return candidate


def approve_login_code(conn, code, telegram_user, chat_id):
    tg_user_id = int(telegram_user["id"])
    username = telegram_user.get("username")
    first_name = telegram_user.get("first_name")
    last_name = telegram_user.get("last_name")
    display_name = sanitize_display_name(
        format_display_name(telegram_user),
        f"Пользователь {tg_user_id}",
    )

    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT id, status, expires_at, user_id
            FROM telegram_auth_requests
            WHERE code = %s
            FOR UPDATE
            """,
            [code],
        )
        request_row = cur.fetchone()

        if not request_row:
            return "not_found", "Код входа не найден. Получите новый код на сайте."

        if request_row["status"] != "pending":
            return "used", "Этот код уже использован или больше не активен."

        if request_row["expires_at"] <= datetime.now(timezone.utc):
            cur.execute(
                """
                UPDATE telegram_auth_requests
                SET status = 'expired'
                WHERE id = %s
                """,
                [request_row["id"]],
            )
            conn.commit()
            return "expired", "Срок действия кода истёк. Получите новый код на сайте."

        cur.execute(
            """
            SELECT id, name
            FROM users
            WHERE telegram_user_id = %s
            """,
            [tg_user_id],
        )
        user_row = cur.fetchone()

        if user_row:
            user_id = user_row["id"]
            user_name = user_row["name"]
            cur.execute(
                """
                UPDATE users
                SET telegram_chat_id = %s,
                    telegram_username = %s,
                    telegram_first_name = %s,
                    telegram_last_name = %s,
                    updated_at = now()
                WHERE id = %s
                """,
                [chat_id, username, first_name, last_name, user_id],
            )
        else:
            email = f"tg_{tg_user_id}@telegram.local"
            cur.execute(
                """
                INSERT INTO users (
                    name, email, password_hash,
                    telegram_user_id, telegram_chat_id, telegram_username,
                    telegram_first_name, telegram_last_name
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                RETURNING id, name
                """,
                [
                    display_name,
                    email,
                    PLACEHOLDER_PASSWORD_HASH,
                    tg_user_id,
                    chat_id,
                    username,
                    first_name,
                    last_name,
                ],
            )
            created = cur.fetchone()
            user_id = created["id"]
            user_name = created["name"]

        cur.execute(
            """
            UPDATE telegram_auth_requests
            SET status = 'approved',
                user_id = %s,
                telegram_user_id = %s,
                telegram_chat_id = %s,
                telegram_username = %s,
                approved_at = now()
            WHERE id = %s
            """,
            [user_id, tg_user_id, chat_id, username, request_row["id"]],
        )

        conn.commit()
        return "approved", f"Вход подтверждён. Возвращайтесь на сайт, аккаунт {user_name} уже готов."


def process_message(conn, message):
    text = (message.get("text") or "").strip()
    if not text.startswith("/start"):
        return

    parts = text.split(maxsplit=1)
    payload = ""
    if len(parts) > 1:
        payload = parts[1].strip()

    if payload.startswith("login_"):
        code = payload.replace("login_", "", 1).strip().upper()
        status, reply = approve_login_code(
            conn,
            code,
            message["from"],
            message["chat"]["id"],
        )
        send_telegram_message(message["chat"]["id"], reply)
        print(f"[telegram] login {status}: {code}")
        return

    help_text = "Привет! Используйте кнопку входа через Telegram на сайте и отправьте мне команду /start login_КОД."
    if TELEGRAM_BOT_USERNAME:
        help_text += f"\nБот: @{TELEGRAM_BOT_USERNAME}"
    send_telegram_message(message["chat"]["id"], help_text)


def process_updates(conn):
    if not TELEGRAM_BOT_TOKEN:
        return

    for update in fetch_updates():
        message = update.get("message")
        if not message or "from" not in message or "chat" not in message:
            continue
        try:
            process_message(conn, message)
        except Exception as exc:
            print(f"[telegram] update error: {exc}")
            conn.rollback()


def fetch_notifications(conn):
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT n.id, n.type, n.text, n.created_at,
                   u.name AS target_name,
                   u.telegram_chat_id,
                   a.name AS actor_name
            FROM notifications n
            LEFT JOIN users u ON u.id = n.user_id
            LEFT JOIN users a ON a.id = n.actor_id
            WHERE n.delivered_to_python = false
            ORDER BY n.created_at ASC
            """
        )
        return cur.fetchall()


def mark_delivered(conn, notification_id):
    with conn.cursor() as cur:
        cur.execute(
            "UPDATE notifications SET delivered_to_python = true WHERE id = %s",
            [notification_id],
        )
    conn.commit()


def build_notification_text(item):
    target_name = item["target_name"] or "пользователь"
    actor_name = item["actor_name"] or "Кто-то"
    return f"{actor_name}\n{item['text']}\nДля пользователя: {target_name}"


def deliver_notifications(conn):
    notifications = fetch_notifications(conn)
    for item in notifications:
        try:
            if item["telegram_chat_id"]:
                send_telegram_message(item["telegram_chat_id"], build_notification_text(item))
                print(f"[notify] sent to chat {item['telegram_chat_id']}: {item['text']}")
            else:
                print(f"[notify] skipped (no telegram): {item['text']}")
            mark_delivered(conn, item["id"])
        except Exception as exc:
            print(f"[notify] send error: {exc}")
            conn.rollback()


def main():
    if TELEGRAM_BOT_TOKEN:
        print("Telegram bot mode enabled")
    else:
        print("Telegram bot token is not configured; login and Telegram delivery are disabled")

    while True:
        try:
            with connect() as conn:
                process_updates(conn)
                deliver_notifications(conn)
        except Exception as exc:
            print(f"[notify] error: {exc}")

        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
