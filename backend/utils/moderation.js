const BANNED_PARTS = [
  'хуй',
  'хуи',
  'хуе',
  'хую',
  'хер',
  'пизд',
  'еба',
  'ебл',
  'ебу',
  'ёб',
  'бля',
  'бляд',
  'сук',
  'муд',
  'гандон',
  'шлюх',
  'долбо',
  'уеб',
  'уёб',
  'нах',
  'fuck',
  'shit',
  'bitch',
  'dick',
  'cunt',
];

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/g, '');
}

function containsProfanity(value) {
  const normalized = normalizeText(value);
  if (!normalized) return false;
  return BANNED_PARTS.some((part) => normalized.includes(part));
}

function validateDisplayName(name) {
  const cleaned = String(name || '').trim().replace(/\s+/g, ' ');

  if (!cleaned) {
    return { ok: false, msg: 'Имя не может быть пустым' };
  }

  if (cleaned.length < 2) {
    return { ok: false, msg: 'Имя слишком короткое' };
  }

  if (cleaned.length > 50) {
    return { ok: false, msg: 'Имя слишком длинное' };
  }

  if (containsProfanity(cleaned)) {
    return { ok: false, msg: 'Имя содержит недопустимые слова' };
  }

  return { ok: true, value: cleaned };
}

function sanitizeTelegramDisplayName(name, fallbackLabel) {
  const checked = validateDisplayName(name);
  if (checked.ok) return checked.value;
  return fallbackLabel || 'Пользователь';
}

module.exports = {
  containsProfanity,
  validateDisplayName,
  sanitizeTelegramDisplayName,
};
