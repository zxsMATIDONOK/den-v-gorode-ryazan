function normalizeSearch(text) {
  return text.normalize('NFC').toLocaleLowerCase('ru-RU').replaceAll('ё', 'е');
}

export function filterEvents(events, { query = '', category = '', day = '', venue = '', free = false } = {}) {
  const words = normalizeSearch(query).match(/[\p{L}\p{N}]+/gu) ?? [];

  return events.filter((event) => {
    if ((category && event.category !== category) || (day && event.date !== day)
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
