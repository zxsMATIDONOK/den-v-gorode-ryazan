import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';
import { validateDay } from './src/filters.js';
import eventPhotos from './src/event-photos.json' with { type: 'json' };

test('API returns events linked to known categories and venues', async () => {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  try {
    await server.listen();
    const base = 'http://127.0.0.1:' + server.httpServer.address().port;
    const url = base + '/api/catalog';
    const response = await fetch(url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/json\b/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const { events, categories, venues } = await response.json();
    const published = events.filter((event) => event.source_url);
    assert.ok(published.length >= 10);
    assert.ok(!events.some((event) => event.id === 'signal-live'));
    for (const event of events) {
      assert.ok(categories.some((category) => category.id === event.category));
      assert.ok(venues.some((venue) => venue.id === event.venue_id));
    }
    for (const event of published) {
      assert.equal(validateDay(event.scheduled_date), event.scheduled_date);
      assert.equal(new URL(event.source_url).protocol, 'https:');
    }
    for (const [id, { file, width, height, portrait }] of Object.entries(eventPhotos)) {
      assert.ok(published.some((event) => event.id === id), id);
      assert.ok(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0, file);
      assert.equal(Boolean(portrait), width < height, file);
      const photo = await fetch(base + file);
      assert.equal(photo.status, 200, file);
      assert.match(photo.headers.get('content-type'), /^image\//, file);
      await photo.arrayBuffer();
    }
    const illustration = await fetch(base + '/events.webp');
    assert.equal(illustration.status, 200);
    assert.match(illustration.headers.get('content-type'), /^image\/webp\b/);
    await illustration.arrayBuffer();
    const unsupported = await fetch(url, { method: 'POST' });
    assert.equal(unsupported.status, 405);
    assert.equal(unsupported.headers.get('allow'), 'GET');

    for (const [path, status] of [['/catalog', 200], ['/event/' + published[0].id, 200], ['/403', 403],
      ['/404', 404], ['/wrong-address', 404], ['/event/event-does-not-exist', 404]]) {
      const page = await fetch(base + path, { headers: { Accept: 'text/html' } });
      assert.equal(page.status, status, path);
      assert.match(await page.text(), /id="root"/);
    }
    const legacyPage = await fetch(base + '/nesushchestvuyushchaya-stranitsa', { redirect: 'manual' });
    assert.equal(legacyPage.status, 302);
    assert.equal(legacyPage.headers.get('location'), '/404');
    const head = await fetch(base + '/403', { method: 'HEAD', headers: { Accept: 'text/html' } });
    assert.equal(head.status, 403);
    assert.equal(await head.text(), '');
  } finally {
    await server.close();
  }
});
