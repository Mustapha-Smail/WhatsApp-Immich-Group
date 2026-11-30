import { localToUtc } from './time.js';

/** Placeholders a message template can use. */
export const PLACEHOLDERS = {
  '{prenom}': 'Le prénom (premier mot du nom)',
  '{nom}': 'Le nom complet',
  '{age}': "L'âge atteint (si l'année de naissance est connue)",
};

/** Placeholders of the message sent when several people share a birthday. */
export const GROUP_PLACEHOLDERS = {
  '{prenoms}': 'Les prénoms : « Anna et Paul », « Anna, Paul et Léa »',
  '{noms}': 'Les noms complets, de la même façon',
};

export const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  // Records what would be sent without sending; the real message still goes out once this is off.
  simulate: false,
  // Each message goes out at a random moment in this window, so wishes don't arrive like clockwork.
  sendFrom: '09:00',
  sendTo: '11:00',
  templates: Object.freeze([
    'Joyeux anniversaire {prenom} ! 🎂🎉',
    'Bon anniversaire {prenom} ! 🥳 Toute la famille te souhaite une merveilleuse journée ❤️',
  ]),
  // People celebrated the same day get a single message in the group.
  groupSameDay: true,
  groupTemplates: Object.freeze([
    'Joyeux anniversaire à {prenoms} ! 🎂🎉',
    'Quelle journée ! Bon anniversaire {prenoms} 🥳 Toute la famille vous embrasse ❤️',
  ]),
});

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(value) {
  return TIME.test(value ?? '');
}

export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(month, year = 2024) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Problems with a birthday's fields, as French messages for the UI (empty when valid). */
export function validateBirthday(b, { currentYear = new Date().getUTCFullYear() } = {}) {
  const errors = [];
  if (!b.name?.trim()) errors.push('Le nom est obligatoire');
  if (!Number.isInteger(b.month) || b.month < 1 || b.month > 12) errors.push('Mois invalide');
  else if (!Number.isInteger(b.day) || b.day < 1 || b.day > daysInMonth(b.month)) errors.push('Jour invalide');
  if (b.year != null) {
    if (!Number.isInteger(b.year) || b.year < 1900 || b.year > currentYear) errors.push('Année de naissance invalide');
    else if (b.month === 2 && b.day === 29 && !isLeapYear(b.year)) errors.push(`${b.year} n'est pas une année bissextile`);
  }
  if (b.sendTime != null && !isValidTime(b.sendTime)) errors.push("Heure d'envoi invalide (HH:MM)");
  if (b.sendTimeEnd != null) {
    if (!isValidTime(b.sendTimeEnd)) errors.push("Heure de fin invalide (HH:MM)");
    else if (b.sendTime == null) errors.push("Une heure de fin demande une heure de début");
    else if (isValidTime(b.sendTime) && b.sendTimeEnd < b.sendTime) errors.push("L'heure de fin doit suivre l'heure de début");
  }
  if (!['group', 'private'].includes(b.target ?? 'group')) errors.push('Destinataire invalide');
  if (b.target === 'private' && !phoneToChatId(b.phone)) errors.push('Un numéro de téléphone est nécessaire pour un message privé');
  if (b.phone && !phoneToChatId(b.phone)) errors.push('Numéro de téléphone invalide (format international, ex. +33 6 12 34 56 78)');
  return errors;
}

/** "+33 6 12-34-56-78" -> "33612345678@c.us"; null when it can't be a phone number. */
export function phoneToChatId(phone) {
  if (!phone) return null;
  const trimmed = String(phone).trim();
  const digits = trimmed.replace(/[\s.()-]/g, '').replace(/^\+/, '').replace(/^00/, '');
  if (!/^\d{8,15}$/.test(digits)) return null;
  // A national number (06...) has no country code; WhatsApp needs one.
  if (!trimmed.startsWith('+') && !trimmed.startsWith('00')) return null;
  return `${digits}@c.us`;
}

/** Wall-clock date and time of instant `ms` in `timeZone`. */
export function localParts(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms));
  const get = type => Number(parts.find(part => part.type === type).value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

/** The day the birthday is celebrated in `year`: Feb 29 moves to Feb 28 in other years. */
export function celebrationDay({ month, day }, year) {
  if (month === 2 && day === 29 && !isLeapYear(year)) return { month: 2, day: 28 };
  return { month, day };
}

/** Age reached on the birthday in `year`, or null when the birth year is unknown. */
export function ageIn(birthday, year) {
  return birthday.year == null ? null : year - birthday.year;
}

const minutesOf = time => {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
};

/** Window in which a person's message goes out: their own (an exact time when it has no end), else the shared one. */
export function sendWindow(birthday, { sendFrom, sendTo }) {
  if (birthday.sendTime) return { from: birthday.sendTime, to: birthday.sendTimeEnd ?? birthday.sendTime };
  return { from: sendFrom, to: sendTo };
}

/**
 * Where in its window a person's message falls, in [0, 1). Derived from the person and the year, so it
 * changes every year but stays put across restarts, and the UI can show it in advance.
 */
export function windowPosition(birthdayId, year) {
  let hash = 0x811c9dc5; // FNV-1a
  for (const char of `${birthdayId ?? 0}:${year}:birthday`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash / 2 ** 32;
}

/** UTC epoch (ms) at which the birthday message for `year` is due: a moment in its window, to the second. */
export function sendInstant(birthday, year, { timeZone, sendFrom, sendTo }) {
  const { month, day } = celebrationDay(birthday, year);
  const window = sendWindow(birthday, { sendFrom, sendTo });
  const start = minutesOf(window.from);
  const startMs = localToUtc({ year, month, day, hour: Math.floor(start / 60), minute: start % 60, second: 0 }, timeZone);
  const spanSeconds = Math.max(0, minutesOf(window.to) - start) * 60;
  return startMs + Math.floor(windowPosition(birthday.id, year) * (spanSeconds + 1)) * 1000;
}

const DAY_MS = 86_400_000;

/**
 * Next celebration of the birthday, today included.
 * @returns {{year: number, month: number, day: number, date: string, sendAt: number, window: {from: string, to: string},
 *   age: number|null, daysUntil: number}}
 */
export function nextOccurrence(birthday, now, { timeZone, sendFrom, sendTo }) {
  const today = localParts(now, timeZone);
  let year = today.year;
  let { month, day } = celebrationDay(birthday, year);
  if (month < today.month || (month === today.month && day < today.day)) {
    year++;
    ({ month, day } = celebrationDay(birthday, year));
  }
  const daysUntil = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(today.year, today.month - 1, today.day)) / DAY_MS);
  return {
    year, month, day, date: `${year}-${pad(month)}-${pad(day)}`, daysUntil,
    sendAt: sendInstant(birthday, year, { timeZone, sendFrom, sendTo }), window: sendWindow(birthday, { sendFrom, sendTo }),
    age: ageIn(birthday, year),
  };
}

/**
 * The year whose message is due right now, or null. A message is due from its send time until the end of
 * the same local day, so a bridge that was down at the send time catches up later that day, never the next.
 */
export function dueYear(birthday, now, options) {
  const next = nextOccurrence(birthday, now, options);
  return next.daysUntil === 0 && now >= next.sendAt ? next.year : null;
}

export function firstName(name) {
  return name.trim().split(/\s+/)[0];
}

/** Fills a template's placeholders. `{age}` disappears (with " ans" after it) when the age is unknown. */
export function renderMessage(template, { name, age }) {
  let text = template;
  if (age == null) text = text.replace(/\s*\{age\}(\s*ans)?/g, '');
  return text
    .replaceAll('{prenom}', firstName(name))
    .replaceAll('{nom}', name.trim())
    .replaceAll('{age}', String(age))
    .trim();
}

/** "Anna", "Anna et Paul", "Anna, Paul et Léa". */
export function joinNames(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`;
}

/** Fills a grouped message's placeholders. */
export function renderGroupMessage(template, people) {
  return template
    .replaceAll('{prenoms}', joinNames(people.map(p => firstName(p.name))))
    .replaceAll('{noms}', joinNames(people.map(p => p.name.trim())))
    .trim();
}

/**
 * Whether a person can share a grouped message: wished in the group with the shared templates and window.
 * Someone with their own message, own time or a private message was set up on purpose and keeps their own wish.
 */
export function isGroupable(birthday) {
  return birthday.enabled !== false && birthday.target !== 'private' && !birthday.message?.trim() && !birthday.sendTime;
}

/**
 * Next occurrence of every person. People celebrated on the same day who can be grouped share one moment,
 * and `groupWith` lists the others ({id, name}).
 * @returns {Map<number, ReturnType<typeof nextOccurrence> & {groupWith: Array<{id: number, name: string}>}>}
 */
export function planOccurrences(birthdays, now, options, { groupSameDay = true } = {}) {
  const plans = new Map(birthdays.map(b => [b.id, { ...nextOccurrence(b, now, options), groupWith: [] }]));
  if (!groupSameDay) return plans;
  const byDate = new Map();
  for (const b of birthdays.filter(isGroupable)) {
    const { date } = plans.get(b.id);
    byDate.set(date, [...(byDate.get(date) ?? []), b]);
  }
  for (const [date, members] of byDate) {
    if (members.length < 2) continue;
    const { year } = plans.get(members[0].id);
    // The group's own moment in the window, so it doesn't depend on who happens to be first.
    const sendAt = sendInstant({ ...members[0], id: `group:${date}`, sendTime: null }, year, options);
    for (const b of members) {
      Object.assign(plans.get(b.id), { sendAt, groupWith: members.filter(o => o.id !== b.id).map(o => ({ id: o.id, name: o.name })) });
    }
  }
  return plans;
}

/** Template to use: the person's own message, otherwise one of the shared templates, picked by `random`. */
export function pickTemplate(birthday, templates, random = Math.random) {
  if (birthday.message?.trim()) return birthday.message;
  const usable = templates.filter(t => t.trim());
  if (!usable.length) return DEFAULT_SETTINGS.templates[0];
  return usable[Math.floor(random() * usable.length) % usable.length];
}

/** Merges stored settings over the defaults, dropping anything invalid. */
export function normalizeSettings(stored = {}) {
  const usable = list => (Array.isArray(list) ? list.filter(t => typeof t === 'string' && t.trim()) : null);
  const templates = usable(stored.templates);
  const groupTemplates = usable(stored.groupTemplates);
  // Before send windows there was a single `defaultTime`: it becomes the start of a two-hour window.
  const legacy = isValidTime(stored.defaultTime) ? stored.defaultTime : null;
  const sendFrom = isValidTime(stored.sendFrom) ? stored.sendFrom : legacy ?? DEFAULT_SETTINGS.sendFrom;
  let sendTo = isValidTime(stored.sendTo) ? stored.sendTo : legacy ? addMinutes(legacy, 120) : DEFAULT_SETTINGS.sendTo;
  if (sendTo < sendFrom) sendTo = sendFrom;
  return {
    enabled: typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULT_SETTINGS.enabled,
    simulate: typeof stored.simulate === 'boolean' ? stored.simulate : DEFAULT_SETTINGS.simulate,
    sendFrom,
    sendTo,
    templates: templates?.length ? templates : [...DEFAULT_SETTINGS.templates],
    groupSameDay: typeof stored.groupSameDay === 'boolean' ? stored.groupSameDay : DEFAULT_SETTINGS.groupSameDay,
    groupTemplates: groupTemplates?.length ? groupTemplates : [...DEFAULT_SETTINGS.groupTemplates],
  };
}

/** The options the date functions take, from the stored settings. */
export function scheduleOptions(settings, timeZone) {
  return { timeZone, sendFrom: settings.sendFrom, sendTo: settings.sendTo };
}

function addMinutes(time, minutes) {
  const total = Math.min(minutesOf(time) + minutes, 23 * 60 + 59);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

const pad = n => String(n).padStart(2, '0');
