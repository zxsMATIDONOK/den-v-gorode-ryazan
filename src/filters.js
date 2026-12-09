function normalizeSearch(text) {
  return text.normalize('NFC').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
}

const moscowDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' });
export const moscowDay = (now = new Date()) => moscowDate.format(now);

export function eventKey(event) {
  const title = normalizeSearch(event.title).replace(/[«»“”"]/g, '').replace(/\s+/g, ' ').trim();
  return 'program:' + JSON.stringify([event.category, event.venue_id, title]);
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
  return [...groups.values()];
}

export function filterEvents(events, { query = '', category = '', day = '', venue = '', free = false, from = '' } = {}) {
  const words = normalizeSearch(query).match(/[\p{L}\p{N}]+/gu) ?? [];

  return events.filter((event) => {
    if ((category && event.category !== category) || (day && event.date !== day) || (from && event.date < from)
        || (venue && event.venue_id !== venue) || (free && event.price !== 0)) {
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
