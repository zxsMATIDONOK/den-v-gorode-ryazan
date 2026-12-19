import { validateDay } from './src/filters.js';
import { kinoafishaCinemas } from './catalog-city.mjs';

const monthNames = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const dramaOrigin = 'https://rzndrama.ru';
const philharmonicOrigin = 'https://rznfilarmonia.ru';
const cinemaOrigin = 'https://glz.xn----jtbhhqcetr1b.xn--p1ai';
const kinoafishaOrigin = 'https://www.kinoafisha.info';
const kinoafishaImages = 'https://static.kinoafisha.info';
const timePattern = /\b(?:[01]\d|2[0-3]):[0-5]\d\b/;
const entities = { amp: '&', apos: "'", gt: '>', laquo: '«', lt: '<', nbsp: ' ', quot: '"', raquo: '»', ndash: '–', mdash: '—' };

function text(value = '') {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, entity) => {
    if (entity[0] !== '#') return Object.hasOwn(entities, entity.toLowerCase()) ? entities[entity.toLowerCase()] : whole;
    const number = entity[1].toLowerCase() === 'x' ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : whole;
  }).replace(/\s+/g, ' ').trim();
}

function day(value, month) {
  const [number, name] = text(value).toLowerCase().split(' ');
  if (!/^\d{1,2}$/.test(number) || name !== monthNames[Number(month.slice(5)) - 1]) return '';
  return validateDay(`${month}-${number.padStart(2, '0')}`);
}

function sourceLink(value, pageUrl, pathnamePattern) {
  if (!value) return '';
  try {
    const url = new URL(value, pageUrl);
    return url.protocol === 'https:' && url.origin === new URL(pageUrl).origin && !url.username && !url.password
      && !url.search && !url.hash && pathnamePattern.test(url.pathname) ? url.href : '';
  } catch {
    return '';
  }
}

function pages(today, pageUrl) {
  const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  return [0, 1, 2].map((offset) => {
    const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1)).toISOString().slice(0, 7);
    return { month, url: pageUrl(month) };
  });
}

function dramaDetails(html) {
  // The rendered list is authoritative. Next's inline data adds prices and original posters where present.
  for (const script of html.matchAll(/<script>self\.__next_f\.push\(([^<]*"providedItems[^<]*)\)<\/script>/g)) {
    try {
      const payload = JSON.parse(script[1])[1];
      const row = payload.split('\n').find((line) => line.includes('"providedItems":['));
      const details = JSON.parse(row.slice(row.indexOf(':') + 1))[3]?.[3]?.providedItems;
      if (Array.isArray(details)) return details;
    } catch { /* Optional metadata can change without losing the visible schedule. */ }
  }
  return [];
}

function parseDrama(html, url, month) {
  const section = html.match(/<div class="Afisha_afishaItems__[^\"]+">([\s\S]*?)(?=<footer\b|<script\b|$)/)?.[1];
  if (!section) throw new Error('В афише театра не найден список');
  if (/^\s*<\/div>/.test(section)) return [];

  const rows = section.split(/<div class="Afisha_row__[^\"]+">/).slice(1);
  const details = dramaDetails(html);
  const events = [];
  let date = '';
  for (const row of rows) {
    const dateLabel = row.match(/<p class="Afisha_date__[^\"]+">([^<]*)<\/p>/)?.[1];
    if (dateLabel !== undefined) date = day(dateLabel, month);
    for (const item of row.split(/<div class="Afisha_item__[^\"]+">/).slice(1)) {
      const time = text(item.match(/<p class="Afisha_time__[^\"]+">([^<]*)<\/p>/)?.[1]).match(timePattern)?.[0];
      const anchor = item.match(/<h2 class="Afisha_title__[^\"]+">\s*<a href="([^\"]+)">([\s\S]*?)<\/a>/);
      const title = text(anchor?.[2]);
      const sourceUrl = sourceLink(anchor?.[1], url, /^\/(?:shows|event)\/[a-z\d][a-z\d-]*\/?$/i);
      if (!date || !time || !title || !sourceUrl) continue;

      const subtitle = text(item.match(/<p class="Afisha_subtitle__[^\"]+">([\s\S]*?)<\/p>/)?.[1]);
      const age = item.match(/class="AgeMarker_ageText__[^\"]+">(\d{1,2})\+/)?.[1];
      const datetime = new Date(`${date}T${time}:00+03:00`).toISOString();
      const detail = details.find((option) => option?.datetime === datetime && text(option.title) === title);
      const imageUrl = sourceLink(detail?.cover?.image?.url, url, /^\/api\/media\/file\/[^/]+\.(?:png|jpe?g|webp)$/i);
      const { from, to } = detail?.tickets ?? {};
      const price = Number.isSafeInteger(from) && from >= 0 ? from : undefined;
      const priceLabel = price !== undefined && Number.isSafeInteger(to) && to > price ? `${price}–${to} ₽` : undefined;
      events.push({ date, time, sourceUrl, title, subtitle, age: age === undefined ? undefined : Number(age),
        imageUrl: imageUrl || undefined, price, priceLabel });
    }
  }
  if (!events.length) throw new Error('В афише театра нет распознанных сеансов');
  return events;
}

function philharmonicPoster(html, url) {
  const announcement = html.match(/<h1\s+class="detail-h1"[^>]*>[\s\S]*?<\/h1>([\s\S]*?)(?=<footer\b|$)/i)?.[1];
  const poster = announcement?.match(/<img\b[^>]*\ssrc=["'](\/bitrix\/image_uploader\/[^"']+)["']/i)?.[1];
  return sourceLink(poster, url, /^\/bitrix\/image_uploader\/[^/]+\.(?:png|jpe?g|webp)$/i);
}

function parsePhilharmonic(html, url, month) {
  const [year, monthNumber] = month.split('-');
  const selection = html.match(/<select id="this_mounth">([\s\S]*?)<\/select>/)?.[1];
  const selected = selection?.match(/<option value="01\.(\d{1,2})\.(\d{4})"\s+selected\b/);
  if (Number(selected?.[1]) !== Number(monthNumber) || selected?.[2] !== year) {
    throw new Error('В афише филармонии выбран другой месяц');
  }

  const rows = html.split(/<div class="row" id="bx_\d+_\d+">/).slice(1);
  if (!rows.length && /href="\/afisha\/\d+\/" class="gretButton"/.test(html)) {
    throw new Error('В афише филармонии не распознаны карточки');
  }
  let validRows = 0;
  const events = rows.flatMap((row) => {
    const date = day(row.match(/<div class="leftData">\s*<p>([^<]*)<\/p>/)?.[1], month);
    const hallAndTime = text(row.match(/<p class="type_hall">([\s\S]*?)<\/p>/)?.[1]);
    const time = hallAndTime.match(timePattern)?.[0];
    const subtitle = time ? hallAndTime.slice(0, hallAndTime.indexOf(time)).trim() : '';
    const title = text(row.match(/<p class="item_name">([^<]*)/)?.[1]);
    const sourceUrl = sourceLink(row.match(/<a href="([^\"]+)" class="gretButton">/)?.[1], url, /^\/afisha\/\d+\/$/);
    if (!date || !time || !title || !sourceUrl) return [];
    validRows += 1;
    if (!/^(?:Концертный зал|Зал камерной музыки)$/i.test(subtitle)) return [];

    const age = title.match(/\s+(\d{1,2})\+$/)?.[1];
    const priceText = text(row.match(/<p class="item_price">([\s\S]*?)<\/p>/)?.[1]);
    const amount = priceText.match(/^(?:от\s+)?(\d[\d ]*)\s*(?:₽|руб\.?)(?:\s|$)/i)?.[1];
    const price = /^бесплатно$/i.test(priceText) ? 0 : amount === undefined ? undefined : Number(amount.replaceAll(' ', ''));
    return [{ date, time, sourceUrl, title: age === undefined ? title : title.replace(/\s+\d{1,2}\+$/, ''), subtitle,
      age: age === undefined ? undefined : Number(age), price, priceLabel: price === undefined ? undefined : priceText }];
  });
  if (rows.length && !validRows) throw new Error('В афише филармонии нет распознанных сеансов');
  return events;
}

const cinemaPage = (date) => ({ date, month: date.slice(0, 7), url: `${cinemaOrigin}/date?date=${date}` });

function cinemaDates(html, today) {
  const raw = html.match(/data-calendar-enabled-dates="([^"]+)"/)?.[1];
  if (!raw) return [];
  const dates = JSON.parse(text(raw));
  return [...new Set(dates)].filter((value) => validateDay(value) && value > today).sort().slice(0, 13).map(cinemaPage);
}

function parseCinema(html, url, _month, date) {
  const panel = html.split('id="kino-date-affiche-panel"')[1];
  if (!panel || panel.match(/data-calendar-current="([^"]+)"/)?.[1] !== date) {
    throw new Error('В афише кинотеатра выбрана другая дата');
  }
  const films = panel.split('<div class="kino-list-item">').slice(1);
  const rows = [];
  for (const film of films) {
    const title = text(film.match(/class="kino-list-item__title">([\s\S]*?)<\/h5>/)?.[1]);
    const detail = URL.parse(film.match(/<a href="([^"]+)" class="kino-list-item__image"/)?.[1] ?? '', url);
    if (!title || !detail || detail.origin !== url.origin || !/^\/films\/[a-z\d][a-z\d-]*\/?$/i.test(detail.pathname)) continue;
    detail.search = new URLSearchParams({ date }).toString();
    const imageUrl = sourceLink(film.match(/<picture>[\s\S]*?<img\b[^>]*?\ssrc="([^"]+)"/)?.[1], url,
      /^\/storage\/app\/uploads\/public\/[^?#]+\.(?:jpe?g|webp|png)$/i);
    const age = film.match(/class="kino-list-item__age--triangle[^\"]*">\+(\d{1,2})/);
    const sessions = film.split(/<a\b[^>]*class="kino-list-item__sessions-item\b[^>]*>/).slice(1);
    for (const session of sessions) {
      const time = text(session.match(/class="time">([^<]*)/)?.[1]).match(timePattern)?.[0];
      const hall = text(session.match(/class="hall-type">([^<]*)/)?.[1]);
      const amount = text(session.match(/class="price">([^<]*)/)?.[1]).match(/^(\d[\d ]*)\s*(?:р\.|₽|руб\.?)/i)?.[1];
      if (time) rows.push({ title, date, time, sourceUrl: detail.href, imageUrl, age: age ? Number(age[1]) : undefined,
        price: amount === undefined ? undefined : Number(amount.replaceAll(' ', '')), subtitle: hall, sessionKey: hall });
    }
  }
  if (films.length && !rows.length) throw new Error('В афише кинотеатра нет распознанных сеансов');
  return rows;
}

function parseKinoafisha(html, url) {
  const days = [...html.matchAll(/<article\b[^>]*\bdata-schedule-date="(\d{4}-\d{2}-\d{2})"[^>]*>([\s\S]*?)<\/article>/g)];
  const rows = [];
  for (const [, date, schedule] of days) {
    if (!validateDay(date)) continue;
    for (const movie of schedule.split(/<div\s+class="showtimes_item"[^>]*>/).slice(1)) {
      const link = movie.match(/<a class="showtimesMovie_name" href="([^"]+)">([\s\S]*?)<\/a>/);
      const film = sourceLink(link?.[1], url, /^\/movies\/\d+\/$/);
      const title = text(link?.[2]);
      if (!film || !title) continue;

      const sourceUrl = film.replace('/movies/', '/russia/ryazan/movies/');
      const poster = movie.match(/<picture class="showtimesMovie_poster\b[^>]*>\s*<source srcset="([^"]+)"/)?.[1];
      const imageUrl = sourceLink(poster?.replace('/canvas/120x180/', '/canvas/400x600/').replace(/\.jpg\.webp$/, '.jpg'), kinoafishaImages,
        /^\/k\/movie_posters\/canvas\/400x600\/upload\/movie_posters\/(?:\d+\/)+[a-f\d]+\.(?:jpg\.webp|jpg|webp)$/i);
      for (const format of movie.split(/<div\s+class="showtimes_formatGroup"\s+data-format="/).slice(1)) {
        const subtitle = text(format.split('"', 1)[0]);
        const slots = format.split(/<(?:button|span|div|a)\b[^>]*class="showtimes_session\b[^"]*"/).slice(1);
        for (const slot of slots) {
          const time = text(slot.match(/class="session_time">([^<]+)/)?.[1]).match(timePattern)?.[0];
          if (!time) continue;
          const amount = text(slot.match(/class="session_price">([^<]+)/)?.[1]).match(/^(?:от\s+)?(\d[\d ]*)\s*₽$/);
          const uid = slot.split('>', 1)[0].match(/"uid":"(\d+)"/)?.[1];
          const price = amount ? Number(amount[1].replaceAll(' ', '')) : undefined;
          rows.push({ title, date, time, sourceUrl, imageUrl, subtitle, sessionKey: uid ?? subtitle,
            price, priceLabel: amount?.[0] });
        }
      }
    }
  }
  if (!rows.length) throw new Error('В расписании Киноафиши нет распознанных сеансов');
  return rows;
}

export const liveSources = [
  {
    id: 'drama', origin: dramaOrigin, category: 'theatre', venueId: 'ryazan-drama', image: 1,
    pages: (today) => pages(today, (month) => `${dramaOrigin}/afisha/theater/${month.replace('-', '/')}`),
    parse: parseDrama,
    poster: (html, url) => sourceLink(html.match(/class="CoverImage_cover-photo__[^\"]+"[^>]*background-image:url\(([^)]+)\)/)?.[1],
      url, /^\/api\/media\/file\/[^/]+\.(?:png|jpe?g|webp)$/i),
  },
  {
    id: 'philharmonic', origin: philharmonicOrigin, category: 'music', venueId: 'ryazan-philharmonic', image: 0,
    pages: (today) => pages(today, (month) => `${philharmonicOrigin}/afisha/?mounth=01.${Number(month.slice(5))}.${month.slice(0, 4)}&ver=no`),
    parse: parsePhilharmonic,
    poster: philharmonicPoster,
  },
  { id: 'cinema', origin: cinemaOrigin, category: 'film', venueId: 'kinolux-bars', image: 3,
    pages: (today) => [cinemaPage(today)], morePages: cinemaDates, parse: parseCinema },
  ...kinoafishaCinemas.map(([cinemaId, [venueId]]) => ({
    id: 'kinoafisha-' + cinemaId, origin: kinoafishaOrigin, imageOrigin: kinoafishaImages, venueId, category: 'film', image: 3,
    pages: () => [{ url: `${kinoafishaOrigin}/russia/ryazan/cinema/${cinemaId}/schedule/` }],
    parse: parseKinoafisha,
  })),
];
