import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogDateRange, deduplicateFilmSessions, eventKey, filterEvents, groupEvents, legacyEventKey, validateDay, withFilmKeys } from './filters.js';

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

test('quick date ranges use Moscow calendar days and handle weekend and year boundaries', () => {
  assert.deepEqual(catalogDateRange('today', '2026-12-19'), { from: '2026-12-19', through: '2026-12-19' });
  assert.deepEqual(catalogDateRange('tomorrow', '2026-12-31'), { from: '2027-01-01', through: '2027-01-01' });
  assert.deepEqual(catalogDateRange('weekend', '2026-12-31'), { from: '2027-01-02', through: '2027-01-03' });
  assert.deepEqual(catalogDateRange('weekend', '2027-01-02'), { from: '2027-01-02', through: '2027-01-03' });
  assert.deepEqual(catalogDateRange('weekend', '2027-01-03'), { from: '2027-01-03', through: '2027-01-03' });
});

test('the Pushkin Card filter includes only confirmed sessions inside the selected dates', () => {
  const confirmed = { ...events[1], pushkinCard: true };
  const later = { ...confirmed, date: '2026-11-23' };
  const rows = [events[0], events[1], confirmed, later];
  assert.deepEqual(filterEvents(rows, { ...catalogDateRange('weekend', '2026-11-20'), pushkin: true }), [confirmed]);
  assert.deepEqual(filterEvents(rows, { ...catalogDateRange('weekend', '2026-11-20'), pushkin: true, category: 'theatre' }), []);
});

test('one program card keeps each session and separate venues after filtering', () => {
  const first = { ...events[1], id: 'session-one', time: '12:00' };
  const second = { ...first, id: 'session-two', title: '«ЗЕЛЕНАЯ   ЛИНИЯ»', time: '14:00', media: { file: '/photo.jpg' } };
  const tomorrow = { ...first, id: 'session-three', date: '2026-11-23' };
  const otherVenue = { ...second, id: 'session-four', venue_id: 'mirror' };
  const rows = [first, second, tomorrow, otherVenue];

  assert.equal(eventKey(first), eventKey(second));
  const groups = groupEvents(rows);
  assert.deepEqual(groups.map((group) => group.sessions.map(({ id }) => id)), [
    ['session-one', 'session-two', 'session-three'], ['session-four'],
  ]);
  assert.equal(groups[0].id, first.id);
  assert.equal(groups[0].media.file, '/photo.jpg');
  const dayGroups = groupEvents(filterEvents(rows, { day: '2026-11-22', venue: 'frame' }));
  assert.equal(dayGroups.length, 1);
  assert.deepEqual(dayGroups[0].sessions.map(({ time }) => time), ['12:00', '14:00']);
});

test('one film covers all cinemas and retains working venue and date filters', () => {
  const film = { ...events[1], title: 'Ёлки-13', id: 'one', time: '12:00' };
  const official = 'https://www.kinoafisha.info/russia/ryazan/movies/8385250/';
  const rows = withFilmKeys([
    film,
    { ...film, id: 'two', venue_id: 'mirror', title: '«Ёлки 13»', source_url: official, media: { file: '/photo.jpg' } },
    { ...film, id: 'three', venue_id: 'mirror', date: '2026-11-23', source_url: official + '#submenu' },
  ]);
  const [group] = groupEvents(rows);
  assert.equal(groupEvents(rows).length, 1);
  assert.deepEqual(group.sessions.map(({ id }) => id), ['one', 'two', 'three']);
  assert.equal(group.media.file, '/photo.jpg');
  assert.equal(eventKey(rows[0]), eventKey(rows[2]));
  assert.equal(legacyEventKey(rows[0]), eventKey(film));
  assert.deepEqual(groupEvents(filterEvents(rows, { day: '2026-11-22', venue: 'mirror' }))[0].sessions, [rows[1]]);
});

test('same-name films with different source IDs remain separate and unverified IDs cannot resolve a title', () => {
  const film = { ...events[1], title: 'Один дома', id: 'original' };
  const remake = { ...film, id: 'remake' };
  const local = { ...film, id: 'local', venue_id: 'bars' };
  const rows = withFilmKeys([
    { ...film, source_url: 'https://www.kinoafisha.info/russia/ryazan/movies/5412785/' },
    { ...remake, source_url: 'https://www.kinoafisha.info/russia/ryazan/movies/8363237/' },
    { ...local, source_url: 'https://www.kinoafisha.info.example/russia/ryazan/movies/5412785/' },
    events[0],
  ]);
  assert.equal(new Set(rows.slice(0, 3).map(eventKey)).size, 3);
  assert.equal(eventKey(rows[2]), eventKey(withFilmKeys([local])[0]));
  assert.equal(rows[3], events[0]);
  assert.equal(eventKey(rows[3]), legacyEventKey(events[0]));
});

test('Bars keeps distinct halls and formats without an overlapping generic cinema session', () => {
  const film = { ...events[1], venue_id: 'kinolux-bars', time: '12:00' };
  const external = { ...film, source_url: 'https://www.kinoafisha.info/russia/ryazan/movies/8386399/', subtitle: '2D' };
  const native = { ...film, source_url: 'https://glz.xn----jtbhhqcetr1b.xn--p1ai/films/example/' };
  const rows = withFilmKeys([
    { ...external, id: 'generic', media: { file: '/photo.jpg' } },
    { ...native, id: 'hall-one', subtitle: 'Зал 1' },
    { ...native, id: 'hall-two', subtitle: 'Зал 2' },
    { ...external, id: 'three-d', subtitle: '3D' },
    { ...external, id: 'later', time: '15:00' },
    { ...external, id: 'other-venue', venue_id: 'mirror' },
    { ...external, id: 'remake', source_url: 'https://www.kinoafisha.info/russia/ryazan/movies/5412785/', title: 'Одноимённый ремейк' },
  ]);
  const expected = ['hall-one', 'hall-two', 'three-d', 'later', 'other-venue'];
  assert.deepEqual(deduplicateFilmSessions(rows).map(({ id }) => id), [...expected, 'remake']);
  const [group] = groupEvents(rows);
  assert.deepEqual(group.sessions.map(({ id }) => id), expected);
  assert.equal(group.media.file, '/photo.jpg');
});
