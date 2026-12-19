import assert from 'node:assert/strict';
import test from 'node:test';
import { liveSources } from './live-catalog-sources.mjs';

test('cinema reads advertised future days and keeps the original poster and separate halls', () => {
  const cinema = liveSources.find(({ id }) => id === 'cinema');
  const [page] = cinema.pages('2026-12-09');
  const poster = '/storage/app/uploads/public/test/thumb_5_400_600_0_0_crop.jpg';
  const html = `<div id="kino-date-affiche-panel"><a data-calendar-current="2026-12-09"
    data-calendar-enabled-dates="&#x5B;&quot;2026-12-09&quot;,&quot;2026-12-26&quot;&#x5D;"></a>
    <div class="kino-list-item"><a href="/films/kino?date=2026-12-09" class="kino-list-item__image">
    <picture><img src="${poster}" width="400" height="600"></picture></a>
    <h5 class="kino-list-item__title">Кино</h5><div class="kino-list-item__age--triangle pink">+6</div>
    ${[1, 2].map((hall) => `<a class="kino-list-item__sessions-item"><div class="time">10:00</div>
      <div class="price">300р.</div><div class="hall-type">Зал ${hall}</div></a>`).join('')}</div>`;
  assert.deepEqual(cinema.morePages(html, page.date).map(({ date }) => date), ['2026-12-26']);
  const sessions = cinema.parse(html, new URL(page.url), page.month, page.date);
  assert.deepEqual(sessions.map(({ date, time, price, age, sessionKey }) => [date, time, price, age, sessionKey]), [
    [page.date, '10:00', 300, 6, 'Зал 1'], [page.date, '10:00', 300, 6, 'Зал 2'],
  ]);
  assert.ok(sessions.every(({ imageUrl }) => imageUrl === new URL(poster, page.url).href));
  assert.throws(() => cinema.parse(html, new URL(page.url), page.month, '2026-12-10'));
});

const [drama, philharmonic] = liveSources;

test('Kinoafisha reads films and separate screening dates across months', () => {
  const source = liveSources.find(({ venueId }) => venueId === 'kinolux-malina');
  const url = new URL(source.pages()[0].url);
  const poster = 'https://static.kinoafisha.info/k/movie_posters/canvas/120x180/upload/movie_posters/1/2/3/456/c91bafb58635c0fd0f47db63716b50fb.jpg.webp';
  const day = (date, id, time) => `<article data-schedule-date="${date}">
    <div class="showtimes_item" data-ScheduleSearch-item="Ёлки 13">
    <picture class="showtimesMovie_poster picture"><source srcset="${poster}"></picture>
    <a class="showtimesMovie_name" href="/movies/456/">Ёлки 13</a>
    <div class="showtimes_formatGroup" data-format="2D">
    <button class="showtimes_session session" data-param='{"uid":"${id}"}'>
    <span class="session_time">${time}</span><span class="session_price">от 450 ₽</span></button></div></div></article>`;
  const sessions = source.parse(day('2026-12-31', 12, '13:00') + day('2027-01-01', 13, '14:30'), url);
  assert.deepEqual(sessions.map(({ date, time, priceLabel, sessionKey }) => [date, time, priceLabel, sessionKey]), [
    ['2026-12-31', '13:00', 'от 450 ₽', '12'], ['2027-01-01', '14:30', 'от 450 ₽', '13'],
  ]);
  assert.equal(sessions[0].sourceUrl, 'https://www.kinoafisha.info/russia/ryazan/movies/456/');
  assert.equal(sessions[0].imageUrl, poster.replace('120x180', '400x600').replace(/\.webp$/, ''));
  assert.equal(source.parse(day('2027-01-01', 13, '14:30').replace('static.kinoafisha.info', 'unrelated.example'), url)[0].imageUrl, '');
});
const [dramaPage] = drama.pages('2026-12-08');
const [philharmonicPage] = philharmonic.pages('2026-12-08');

test('source schedule spans the current month and two upcoming months', () => {
  for (const source of [drama, philharmonic]) {
    const pages = source.pages('2026-12-31');
    assert.deepEqual(pages.map(({ month }) => month), ['2026-12', '2027-01', '2027-02']);
    assert.ok(pages.every(({ url }) => new URL(url).origin === source.origin));
  }
});

test('theater imports separate sessions on the same day and recognizes an empty schedule', () => {
  const row = (date, time, href = '/shows/skazka-severa') => `<div class="Afisha_row__a"><div class="Afisha_dateBlock__b">
    ${date ? `<p class="Afisha_date__a">${date}</p>` : ''}</div><div class="Afisha_item__b">
    <p class="Afisha_time__a">${time}</p><h2 class="Afisha_title__a"><a href="${href}">Сказка &laquo;Севера&raquo;</a></h2>
    <p class="Afisha_subtitle__a">Для детей</p><i class="AgeMarker_ageText__a">0+</i></div></div>`;
  const schedule = `<div class="Afisha_afishaItems__a">${row('18 декабря', '10:00')}${row('', '12:30')}
    ${row('19 декабря', '10:00', 'https://example.com/shows/skazka-severa')}${row('20 января', '10:00')}${row('', '12:30')}</div>`;
  const events = drama.parse(schedule, new URL(dramaPage.url), dramaPage.month);
  assert.deepEqual(events.map(({ date, time }) => `${date} ${time}`), ['2026-12-18 10:00', '2026-12-18 12:30']);
  assert.equal(events[0].title, 'Сказка «Севера»');
  assert.equal(events[0].age, 0);
  assert.deepEqual(drama.parse('<div class="Afisha_afishaItems__a"></div>', new URL(dramaPage.url), dramaPage.month), []);
  assert.throws(() => drama.parse('<div>Изменилась разметка</div>', new URL(dramaPage.url), dramaPage.month));
});

test('philharmonic validates the selected month and skips off-site venues', () => {
  const month = '<select id="this_mounth"><option value="01.12.2026" selected>Декабрь 2026</option></select>';
  const row = (id, venue, price = '') => `<div class="row" id="bx_1_${id}"><div class="leftData"><p>9 декабря</p></div>
    <p class="item_name">Новогодний концерт 6+</h3><p class="type_hall">${venue} 19:00</p>
    <p class="item_price">${price}</p><a href="/afisha/${id}/" class="gretButton">Подробнее</a></div>`;
  const url = new URL(philharmonicPage.url);
  const html = month + row(19, 'Зал камерной музыки', 'от 400 ₽') + row(20, 'Площадка в другом городе');
  const events = philharmonic.parse(html, url, philharmonicPage.month);
  assert.equal(events.length, 1);
  assert.equal(events[0].sourceUrl, 'https://rznfilarmonia.ru/afisha/19/');
  assert.equal(events[0].age, 6);
  assert.equal(events[0].title, 'Новогодний концерт');
  assert.equal(events[0].price, 400);
  assert.throws(() => philharmonic.parse(html, url, '2027-01'));
});

test('philharmonic uses the event poster and ignores the artist photo', () => {
  const url = new URL('https://rznfilarmonia.ru/afisha/18718/');
  const announcement = '<h1 class="detail-h1">Щелкунчик</h1>' +
    "<div class=\"imgArt\" style=\"background: url('/upload/iblock/artist.jpg')\"></div>";
  const poster = '<img width="701" src="/bitrix/image_uploader/щелкунчик.jpg" height="552">';
  assert.equal(philharmonic.poster(announcement + poster, url), new URL('/bitrix/image_uploader/щелкунчик.jpg', url).href);
  assert.equal(philharmonic.poster(announcement, url), '');
  assert.equal(philharmonic.poster(announcement + '<footer>' + poster, url), '');
});
