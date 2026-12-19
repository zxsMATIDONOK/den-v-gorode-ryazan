function normalizeSearch(text) {
  return text.normalize('NFC').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
}

const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
export const moscowDay = (now = new Date()) => moscowDate.format(now);

export function offsetDate(days, key) {
  const date = new Date(key + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function catalogDateRange(period, today) {
  if (period === 'today') return { from: today, through: today };
  if (period === 'tomorrow') {
    const tomorrow = offsetDate(1, today);
    return { from: tomorrow, through: tomorrow };
  }
  if (period === 'weekend') {
    const weekday = new Date(today + 'T12:00:00Z').getUTCDay();
    if (weekday === 0) return { from: today, through: today };
    return { from: offsetDate(6 - weekday, today), through: offsetDate(7 - weekday, today) };
  }
  return {};
}

export function legacyEventKey(event) {
  const title = normalizeSearch(event.title).replace(/[«»“”"]/g, '').replace(/\s+/g, ' ').trim();
  return 'program:' + JSON.stringify([event.category, event.venue_id, title]);
}

export function eventKey(event) {
  return event.filmKey ?? legacyEventKey(event);
}

function filmTitle(title) {
  return normalizeSearch(title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function kinoafishaFilmId(event) {
  return event.source_url?.match(/^https:\/\/www\.kinoafisha\.info\/russia\/ryazan\/movies\/(\d+)\/?(?:[?#].*)?$/)?.[1];
}

export function withFilmKeys(events) {
  const idsByTitle = new Map();
  for (const event of events) {
    if (event.category !== 'film') continue;
    const id = kinoafishaFilmId(event);
    if (!id) continue;

    const title = filmTitle(event.title);
    const previous = idsByTitle.get(title);
    idsByTitle.set(title, previous === undefined || previous === id ? id : null);
  }

  return events.map((event) => {
    if (event.category !== 'film') return event;

    const title = filmTitle(event.title);
    const id = kinoafishaFilmId(event) ?? idsByTitle.get(title);
    return { ...event, filmKey: id ? 'film:kinoafisha:' + id : 'film:title:' + title };
  });
}

function filmScreeningKey(event) {
  return JSON.stringify([eventKey(event), event.venue_id, event.date ?? event.scheduled_date, event.time]);
}

export function deduplicateFilmSessions(events) {
  const nativeHalls = new Set();
  for (const event of events) {
    if (event.category === 'film' && event.venue_id === 'kinolux-bars' &&
        event.source_url?.startsWith('https://glz.xn----jtbhhqcetr1b.xn--p1ai/films/') &&
        /^зал\s+\d+$/i.test(event.subtitle?.trim())) {
      nativeHalls.add(filmScreeningKey(event));
    }
  }
  if (!nativeHalls.size) return events;

  // Keep the cinema's hall-specific sessions over an overlapping generic listing.
  return events.filter((event) => !(event.category === 'film' && event.venue_id === 'kinolux-bars' &&
    kinoafishaFilmId(event) && /^(?:2d)?$/i.test(event.subtitle?.trim() ?? '') &&
    nativeHalls.has(filmScreeningKey(event))));
}

export function groupEvents(events) {
  const groups = new Map();
  for (const event of events) {
    const key = eventKey(event);
    const group = groups.get(key);
    if (group) {
      group.sessions.push(event);
      group.media ||= event.media;
    } else {
      groups.set(key, { ...event, key, sessions: [event] });
    }
  }
  for (const group of groups.values()) {
    if (group.category === 'film') group.sessions = deduplicateFilmSessions(group.sessions);
  }
  return [...groups.values()];
}

export function filterEvents(events, { query = '', category = '', day = '', venue = '', free = false, from = '', through = '', pushkin = false } = {}) {
  const words = normalizeSearch(query).match(/[\p{L}\p{N}]+/gu) ?? [];

  return events.filter((event) => {
    if ((category && event.category !== category) || (day && event.date !== day) || (from && event.date < from)
        || (through && event.date > through) || (venue && event.venue_id !== venue) || (free && event.price !== 0)
        || (pushkin && event.pushkinCard !== true)) {
      return false;
    }

    if (!words.length) return true;

    const text = normalizeSearch([event.title, event.subtitle, event.venueName, event.categoryName].join(' '));
    return words.every((word) => text.includes(word));
  });
}

export function validateDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return '';

  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value ? value : '';
}
