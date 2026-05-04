TRUNCATE TABLE
    notifications,
    comments,
    subscriptions,
    reports,
    likes,
    video_views,
    videos,
    sessions
RESTART IDENTITY CASCADE;

DELETE FROM users
WHERE email LIKE '%@telegram.local'
   OR email IN (
       'alex@screening.ru',
       'maria@screening.ru',
       'dima@screening.ru',
       'anna@screening.ru',
       'sergey@screening.ru'
   );

-- categories and report_reasons stay in place because the app needs them.
