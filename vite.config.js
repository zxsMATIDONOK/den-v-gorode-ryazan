import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { categories, events, venues } from './catalog-data.mjs';
import { startLiveCatalog } from './live-catalog-refresh.mjs';
import { liveSources } from './live-catalog-sources.mjs';
import { createLiveStore } from './live-catalog-store.mjs';

const dataDirectory = new URL('./data/', import.meta.url);
const pages = new Set(['/', '/index.html', '/catalog', '/calendar', '/venues', '/saved']);
const demoEvents = ['signal-live', 'red-thread', 'light-study', 'second-frame', 'clay-and-form', 'open-yard'];
const demoVenues = ['signal', 'scene', 'contour', 'frame', 'forma', 'yard'];

function openCatalog(inMemory) {
  if (!inMemory) mkdirSync(dataDirectory, { recursive: true });
  const db = new DatabaseSync(inMemory ? ':memory:' : fileURLToPath(new URL('afisha.sqlite', dataDirectory)));

  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, label TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS venues (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, image INTEGER NOT NULL, description TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL REFERENCES categories(id),
        venue_id TEXT NOT NULL REFERENCES venues(id), day_offset INTEGER NOT NULL,
        time TEXT NOT NULL, price INTEGER NOT NULL, age INTEGER NOT NULL, image INTEGER NOT NULL,
        subtitle TEXT NOT NULL, description TEXT NOT NULL, scheduled_date TEXT, source_url TEXT, price_label TEXT
      );
    `);

    const insertCategory = db.prepare('INSERT INTO categories VALUES (?, ?) ON CONFLICT(id) DO NOTHING');
    const insertVenue = db.prepare('INSERT INTO venues VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING');
    const columns = new Set(db.prepare('PRAGMA table_info(events)').all().map(({ name }) => name));
    for (const name of ['scheduled_date', 'source_url', 'price_label']) {
      if (!columns.has(name)) db.exec('ALTER TABLE events ADD COLUMN ' + name + ' TEXT');
    }
    const removeDemoEvent = db.prepare('DELETE FROM events WHERE id = ? AND scheduled_date IS NULL');
    const removeDemoVenue = db.prepare('DELETE FROM venues WHERE id = ? AND NOT EXISTS (SELECT 1 FROM events WHERE venue_id = venues.id)');
    for (const id of demoEvents) removeDemoEvent.run(id);
    for (const id of demoVenues) removeDemoVenue.run(id);
    const insertEvent = db.prepare(`
      INSERT INTO events (id, title, category, venue_id, day_offset, time, price, age, image, subtitle, description, scheduled_date, source_url, price_label)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `);
    for (const category of categories) insertCategory.run(...category);
    for (const venue of venues) insertVenue.run(...venue);
    for (const event of events) {
      insertEvent.run(event.id, event.title, event.category, event.venueId, event.time, event.price ?? -1,
        event.age ?? -1, event.image, event.subtitle, event.description, event.date, event.sourceUrl, event.priceLabel ?? null);
    }
    db.exec('COMMIT');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function catalogApi(server) {
  const testing = server.config.mode === 'test';
  const db = openCatalog(testing);
  const store = createLiveStore(db);
  const stopRefresh = !(testing || server.config.mode === 'snapshot') && server.httpServer ? startLiveCatalog({ sources: liveSources, store, seedEvents: events }) : null;
  server.httpServer?.once('close', () => {
    stopRefresh?.();
    db.close();
  });

  db.exec(`CREATE TEMP VIEW catalog_events AS
    SELECT id, title, category, venue_id, day_offset, time, price, age, image, subtitle, description,
      scheduled_date, source_url, price_label, image_url FROM live_events
    UNION ALL SELECT id, title, category, venue_id, day_offset, time, price, age, image, subtitle, description,
      scheduled_date, source_url, price_label, NULL FROM events WHERE NOT EXISTS (SELECT 1 FROM live_events WHERE id = events.id)`);
  const listCategories = db.prepare('SELECT * FROM categories WHERE EXISTS (SELECT 1 FROM catalog_events WHERE category = categories.id) ORDER BY rowid');
  const listVenues = db.prepare('SELECT * FROM venues ORDER BY rowid');
  const listEvents = db.prepare('SELECT * FROM catalog_events ORDER BY scheduled_date, day_offset, time, id');
  const findEvent = db.prepare('SELECT 1 FROM catalog_events WHERE id = ?');

  server.middlewares.use((request, response, next) => {
    if (request.url?.split('?')[0] !== '/api/catalog') return next();
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET') {
      response.statusCode = 405;
      response.setHeader('Allow', 'GET');
      response.end(JSON.stringify({ error: 'Допустим только GET' }));
      return;
    }
    try {
      response.end(JSON.stringify({
        categories: listCategories.all(),
        venues: listVenues.all(),
        events: listEvents.all(),
      }));
    } catch (error) {
      console.error(error);
      response.statusCode = 500;
      response.end(JSON.stringify({ error: 'Не удалось загрузить афишу' }));
    }
  });

  // Run after Vite's static files and HTML fallback, before its 200 HTML response.
  return () => {
    const isDev = typeof server.transformIndexHtml === 'function';
    const indexFile = resolve(server.config.root, isDev ? '' : server.config.build.outDir, 'index.html');

    server.middlewares.use(async (request, response, next) => {
      if (request.url !== '/index.html') return next();
      const path = request.originalUrl.split('?')[0].replace(/\/$/, '') || '/';
      if (path === '/nesushchestvuyushchaya-stranitsa') {
        response.writeHead(302, { Location: '/404', 'Cache-Control': 'no-store' }).end();
        return;
      }
      try {
        if (pages.has(path) || (path.startsWith('/event/') && findEvent.get(path.slice(7)))) return next();
        const template = await readFile(indexFile, 'utf-8');
        const html = isDev ? await server.transformIndexHtml('/index.html', template, request.originalUrl) : template;
        response.statusCode = path === '/403' ? 403 : 404;
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        response.end(request.method === 'HEAD' ? undefined : html);
      } catch (error) {
        next(error);
      }
    });
  };
}

export default defineConfig({
  plugins: [{ name: 'catalog-api', configureServer: catalogApi, configurePreviewServer: catalogApi }],
});
