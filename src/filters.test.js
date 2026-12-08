import assert from 'node:assert/strict';
import test from 'node:test';
import { filterEvents, validateDay } from './filters.js';

const events = [
  {
    title: 'Красная нить', subtitle: 'Камерный спектакль', venueName: 'Сцена № 2',
    categoryName: 'Театр', category: 'theatre', date: '2026-11-21', venue_id: 'scene', price: 650,
  },
  {
    title: 'Зелёная линия', subtitle: 'Вечер короткого метра', venueName: 'Кадр',
    categoryName: 'Кино', category: 'film', date: '2026-11-22', venue_id: 'frame', price: 0,
  },
];

test('catalog search matches words across event fields in any order', () => {
  assert.deepEqual(filterEvents(events, { query: '  СЦЕНА   красная 2 ' }), [events[0]]);
  assert.deepEqual(filterEvents(events, { query: 'зеленая вечер кино' }), [events[1]]);
  assert.deepEqual(filterEvents(events, { query: 'фестиваль красная' }), []);
  assert.deepEqual(filterEvents(events, { query: ' \t' }), events);
});

test('catalog combines search, category, date, venue and free admission', () => {
  const filters = { query: 'линия', category: 'film', day: '2026-11-22', venue: 'frame', free: true };
  assert.deepEqual(filterEvents(events, filters), [events[1]]);
  assert.deepEqual(filterEvents(events, { ...filters, day: '2026-11-21' }), []);
  assert.deepEqual(filterEvents(events, { ...filters, venue: 'scene' }), []);
  assert.deepEqual(filterEvents(events, { ...filters, category: 'theatre' }), []);
  assert.deepEqual(filterEvents(events, { query: 'красная', free: true }), []);
});

test('catalog URL dates must be real calendar days in ISO format', () => {
  assert.equal(validateDay('2028-02-29'), '2028-02-29');
  for (const invalid of [null, '2026-02-29', '2026-13-01', '21.11.2026', '0000-01-01']) {
    assert.equal(validateDay(invalid), '');
  }
});
