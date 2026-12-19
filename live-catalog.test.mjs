import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { refreshLiveCatalog } from './live-catalog-refresh.mjs';
import { createLiveStore } from './live-catalog-store.mjs';
import { liveSources } from './live-catalog-sources.mjs';
import { filterEvents, moscowDay } from './src/filters.js';

test('import covers successive months and keeps the last snapshot on failure', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE categories (id TEXT PRIMARY KEY); INSERT INTO categories VALUES ('theatre');
      CREATE TABLE venues (id TEXT PRIMARY KEY); INSERT INTO venues VALUES ('drama');`);
    const source = {
      id: 'test', origin: 'https://theatre.example', venueId: 'drama', category: 'theatre', image: 1,
      pages: () => ['2026-12', '2027-01'].map((month) => ({ month, url: `https://theatre.example/${month}` })),
      parse: (body, _url, month) => JSON.parse(body).map(({ day, time, price }) => ({
        title: 'Спектакль', date: `${month}-${day}`, time, price, sourceUrl: '/shows/example', imageUrl: 'https://other.example/poster.jpg',
      })),
    };
    const first = [{ day: '12', time: '10:00', price: 250 }, { day: '12', time: '14:00', price: 300 }];
    const responses = new Map([['/2026-12', first], ['/2027-01', [{ day: '03', time: '14:00', price: 400 }]]]);
    const options = {
      sources: [source], store: createLiveStore(db), today: '2026-12-08', signal: new AbortController().signal,
      seedEvents: [{ id: 'original-card', title: 'Спектакль', venueId: 'drama', date: '2026-12-12', time: '10:00', sourceUrl: 'https://theatre.example/shows/example' }],
      report: () => {},
      request: async (url) => new Response(JSON.stringify(responses.get(url.pathname)), {
        headers: { 'content-type': 'text/html' }, status: responses.has(url.pathname) ? 200 : 503,
      }),
    };
    const list = db.prepare('SELECT id, scheduled_date, time, price, image_url FROM live_events ORDER BY scheduled_date, time');
    assert.deepEqual(await refreshLiveCatalog(options), [3]);
    const original = list.all();
    assert.deepEqual(original.map((row) => row.scheduled_date), ['2026-12-12', '2026-12-12', '2027-01-03']);
    assert.equal(new Set(original.map((row) => row.id)).size, 3);
    assert.equal(original[0].id, 'original-card');
    assert.equal(original[0].image_url, null);
    responses.set('/2026-12', [{ ...first[0], price: 450 }]);
    responses.delete('/2027-01');
    assert.deepEqual(await refreshLiveCatalog(options), [1]);
    const next = list.all();
    assert.equal(next[0].id, original[0].id);
    assert.equal(next[0].price, 450);
    assert.deepEqual(next[1], original[2]);
    responses.set('/2026-12', []);
    assert.deepEqual(await refreshLiveCatalog(options), [0]);
    assert.deepEqual(list.all(), next);
    responses.set('/2026-12', [{ ...first[0], day: '32' }]);
    assert.deepEqual(await refreshLiveCatalog(options), [0]);
    assert.deepEqual(list.all(), next);
  } finally {
    db.close();
  }
});

test('source windows and the upcoming filter use Moscow dates across the New Year', () => {
  const today = moscowDay(new Date('2026-12-31T21:00:00Z'));
  assert.equal(today, '2027-01-01');
  for (const source of liveSources.filter(({ id }) => id === 'drama' || id === 'philharmonic')) {
    assert.deepEqual(source.pages('2026-12-08').map(({ month }) => month), ['2026-12', '2027-01', '2027-02']);
  }
  const events = [{ date: '2026-12-31' }, { date: today }, { date: '2027-02-01' }];
  assert.deepEqual(filterEvents(events, { from: today }), events.slice(1));
  assert.deepEqual(filterEvents(events, { day: '2026-12-31' }), events.slice(0, 1));
});
