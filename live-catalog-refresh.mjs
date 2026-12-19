import { createHash } from 'node:crypto';
import { moscowDay, validateDay } from './src/filters.js';

const refreshInterval = 3 * 60 * 60 * 1000;
const maxPageBytes = 2 * 1024 * 1024;
const normalizeTitle = (title) => title.normalize('NFC').toLowerCase().replaceAll('ё', 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sessionKey = (venue, date, time) => `${venue}/${date}T${time}`;

function officialUrl(value, page) {
  if (!value) return null;
  const url = URL.parse(value, page);
  if (url?.protocol !== 'https:' || url.origin !== page.origin || url.username || url.password) return null;
  url.hash = '';
  return url.href;
}

async function downloadPage(url, signal, request) {
  const response = await request(url, {
    redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    headers: { Accept: 'text/html' },
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html') || !response.body) {
    await response.body?.cancel();
    throw new Error(`Ответ источника HTTP ${response.status}`);
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > maxPageBytes) throw new Error('Слишком большой ответ источника');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function fillPosters(source, store, today, signal, request, checked) {
  const origin = new URL(source.origin);
  const now = Date.now();
  const candidates = store.missingPhotos(source.id, today).map((row) => row.source_url)
    .filter((url) => (checked.get(url) ?? 0) <= now).slice(0, 24);

  for (let index = 0; index < candidates.length && !signal.aborted; index += 4) {
    await Promise.all(candidates.slice(index, index + 4).map(async (url) => {
      try {
        const address = officialUrl(url, origin);
        if (!address) return;
        const page = new URL(address);
        const html = await downloadPage(page, signal, request);
        const photo = officialUrl(source.poster(html, page), origin);
        if (signal.aborted) return;
        if (photo) store.updatePhoto(source.id, url, photo);
        else checked.set(url, now + 24 * 60 * 60 * 1000);
      } catch { /* A missing poster doesn't invalidate the schedule. */ }
    }));
  }
}

export async function refreshLiveCatalog({ sources, store, seedEvents, signal, today = moscowDay(), request = fetch, report = console.warn, checkedPhotos = new Map() }) {
  const seeds = new Map();
  for (const event of seedEvents) {
    const key = sessionKey(event.venueId, event.date, event.time);
    seeds.set(key, [...(seeds.get(key) ?? []), event]);
  }

  return Promise.all(sources.map(async (source) => {
    let updated = 0;
    const photos = source.poster ? new Map(store.knownPhotos(source.id).map((row) => [row.source_url, row.image_url])) : new Map();
    const pages = source.pages(today);
    for (const { month, date, url } of pages) {
      if (signal.aborted) break;
      try {
        const page = new URL(url);
        if (page.protocol !== 'https:' || page.origin !== source.origin || page.username || page.password) {
          throw new Error('Недопустимый адрес источника');
        }
        const html = await downloadPage(page, signal, request);
        if (source.morePages && date === today) pages.push(...source.morePages(html, today));
        const sessions = source.parse(html, page, month, date);
        if (!sessions.length) continue;
        const rows = new Map();
        for (const session of sessions) {
          const title = session.title?.trim();
          const sourceUrl = officialUrl(session.sourceUrl, page);
          if (!title || title.length > 240 || !sourceUrl || !validateDay(session.date) || (month && !session.date.startsWith(month + '-')) || (date && session.date !== date) ||
              !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(session.time)) throw new Error('Некорректная запись в расписании');

          const key = sessionKey(source.venueId, session.date, session.time);
          const canonicalUrl = new URL(sourceUrl);
          canonicalUrl.search = '';
          const seed = seeds.get(key)?.find((event) => normalizeTitle(event.title) === normalizeTitle(title) ||
            new URL(event.sourceUrl).pathname.replace(/\/$/, '') === canonicalUrl.pathname.replace(/\/$/, ''));
          const hash = createHash('sha256').update(`${key}/${canonicalUrl.pathname}${session.sessionKey ? '/' + session.sessionKey : ''}`).digest('hex').slice(0, 20);
          const id = seed?.id ?? `${source.id}-${hash}`;
          rows.set(id, {
            id, title, category: seed?.category ?? source.category, venue_id: source.venueId, day_offset: 0,
            time: session.time, price: Number.isSafeInteger(session.price) && session.price >= 0 ? session.price : seed?.price ?? -1,
            age: [0, 6, 12, 16, 18].includes(session.age) ? session.age : seed?.age ?? -1,
            image: seed?.image ?? source.image,
            image_url: officialUrl(session.imageUrl || photos.get(sourceUrl), source.imageOrigin ? new URL(source.imageOrigin) : page),
            subtitle: session.subtitle?.slice(0, 160) || seed?.subtitle || '',
            description: seed?.description || 'Подробности и условия посещения опубликованы на сайте площадки.',
            scheduled_date: session.date, source_url: sourceUrl, price_label: session.priceLabel ?? (session.price == null ? seed?.priceLabel : null) ?? null,
          });
        }
        if (signal.aborted) break;
        store.replaceSource(`${source.id}:${date || month || 'schedule'}`, [...rows.values()]);
        updated += rows.size;
      } catch (error) {
        if (signal.aborted) break;
        report(`[afisha] ${source.id} ${date || month || 'schedule'}: ${error.message}`);
      }
    }
    if (source.poster && !signal.aborted) await fillPosters(source, store, today, signal, request, checkedPhotos);
    return updated;
  }));
}

export function startLiveCatalog(options) {
  const controller = new AbortController();
  const checkedPhotos = new Map();
  let running = false;
  async function run() {
    if (running) return;
    running = true;
    try {
      for (const [url, expires] of checkedPhotos) if (expires <= Date.now()) checkedPhotos.delete(url);
      const counts = await refreshLiveCatalog({ ...options, signal: controller.signal, checkedPhotos });
      const total = counts.reduce((sum, count) => sum + count, 0);
      if (total) console.info(`[afisha] Синхронизировано сеансов: ${total}`);
    } catch (error) {
      if (!controller.signal.aborted) console.warn(`[afisha] Не удалось синхронизировать расписание: ${error.message}`);
    } finally {
      running = false;
    }
  }
  const timer = setInterval(run, refreshInterval).unref();
  void run();
  return () => {
    clearInterval(timer);
    controller.abort();
  };
}
