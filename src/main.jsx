import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Clapperboard,
  Heart, Image, MapPin, Mic2, Moon, Palette, Search, Sparkles, Sun, Theater, Ticket, X,
} from 'lucide-react';
import { catalogDateRange, deduplicateFilmSessions, eventKey, filterEvents, groupEvents, kinoafishaFilmId, legacyEventKey, moscowDay, offsetDate, validateDay, withFilmKeys } from './filters.js';
import FilmSchedule from './FilmSchedule.jsx';
import VenueMapLink from './VenueMapLink.jsx';
import eventPhotos from './event-photos.json';
import postersBySource from './event-posters-by-source.json';
import venuePhotos from './venue-photos.json';
import pushkinEvents from './pushkin-events.json';
import pushkinScreenings from './pushkin-screenings.json';
import './style.css';
import './navigation.css';

const photosByUrl = new Map(Object.values(eventPhotos).map((photo) => [photo.url, photo]));
const filmReleaseYears = { 'film:kinoafisha:5412785': 1990, 'film:kinoafisha:8363237': 2021 };
const icons = { music: Mic2, theatre: Theater, art: Image, film: Clapperboard, workshop: Palette, city: Sparkles, family: BookOpen, show: Sparkles };
const pathPrefix = import.meta.env.BASE_URL.slice(0, -1);
const staticSite = Boolean(pathPrefix) || import.meta.env.MODE === 'static';
const path = location.pathname.slice(pathPrefix.length).replace(/\/(?:index\.html)?$/, '') || '/';
const routeUrl = (route) => pathPrefix + route + (staticSite && route !== '/' ? '/' : '');
const catalogEndpoint = staticSite ? routeUrl('/') + 'catalog.json' : '/api/catalog';
const pages = new Set(['/', '/catalog', '/calendar', '/venues', '/saved']);
const params = new URLSearchParams(location.search);
const date = (key) => new Date(key + 'T12:00:00Z');
const dateKey = (value) => value.toISOString().slice(0, 10);
const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const sessionPlural = new Intl.PluralRules('ru-RU');
const dateShortcuts = { today: 'Сегодня', tomorrow: 'Завтра', weekend: 'Выходные' };
const sessionLabel = (count) => count + ' ' + ({ one: 'сеанс', few: 'сеанса', many: 'сеансов', other: 'сеансов' })[sessionPlural.select(count)];
const dayLabel = (key) => dayFormat.format(date(key));
const eventDateTime = ({ date, time }) => date + 'T' + time + '+03:00';
const price = (value) => value ? value.toLocaleString('ru-RU') + ' ₽' : 'Бесплатно';
const eventPrice = (event) => event.price_label || (event.price < 0 ? 'Цена не указана' : price(event.price));
const eventTitle = (event) => filmReleaseYears[event.filmKey] ? `${event.title} (${filmReleaseYears[event.filmKey]})` : event.title;
function filmVenues(sessions) {
  const count = new Set(sessions.map(({ venue_id }) => venue_id)).size;
  return count === 1 ? sessions[0].venueName
    : count + ' ' + ({ one: 'кинотеатр', few: 'кинотеатра', many: 'кинотеатров', other: 'кинотеатра' })[sessionPlural.select(count)];
}

function filmPrice(sessions) {
  const listed = sessions.filter(({ price }) => price >= 0);
  if (!listed.length) return 'Цена не указана';
  const minimum = Math.min(...listed.map(({ price }) => price));
  const varies = listed.some((slot) => slot.price > minimum || /^от\s/i.test(slot.price_label ?? ''));
  return minimum > 0 && varies ? 'от ' + price(minimum) : price(minimum);
}

const catalogUrl = (values = {}) => {
  const search = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
  return routeUrl('/catalog') + (search.size ? '?' + search : '');
};
function eventPageUrl(event, { day, venue, pushkin } = {}) {
  const url = routeUrl('/event/' + event.id);
  if (event.category !== 'film') return url;
  const filters = new URLSearchParams(Object.entries({ date: day, venue, pushkin: pushkin ? '1' : '' }).filter(([, value]) => value));
  return filters.size ? url + '?' + filters : url;
}

function Poster({ media, venueId, category, className = '', priority = false, backdrop = false }) {
  const photo = media?.file;
  const [failedPhotos, setFailedPhotos] = useState([]);
  const [portraitPhoto, setPortraitPhoto] = useState(null);
  const smallerPoster = photo?.startsWith('https://static.kinoafisha.info/k/movie_posters/canvas/400x600/')
    ? photo.replace('/canvas/400x600/', '/canvas/120x180/').replace(/\.jpg\.webp$/, '.jpg') : null;
  const venue = venuePhotos[venueId];
  const eventPhoto = [photo, smallerPoster].find((file) => file && !failedPhotos.includes(file));
  const venuePhoto = [venue?.file, venue?.fallbackFile].find((file) => file && !failedPhotos.includes(file));
  const displayedPhoto = eventPhoto || venuePhoto;

  if (!displayedPhoto) {
    const Icon = icons[category] ?? MapPin;
    return <div className={'poster poster-placeholder ' + className}>
      <Icon aria-hidden="true" size={30} />
      <span>{category ? 'Афиша пока недоступна' : 'Фото пока недоступно'}</span>
    </div>;
  }

  const photoSrc = displayedPhoto.startsWith('/') ? pathPrefix + displayedPhoto : displayedPhoto;
  const portrait = eventPhoto && (media?.portrait || displayedPhoto === portraitPhoto);
  const filmPoster = category === 'film' && eventPhoto;
  return <div className={'poster has-photo ' + className + (portrait ? ' portrait-photo' : '') + (filmPoster ? ' film-poster' : '')}>
    {filmPoster && backdrop && <img className="poster-backdrop" src={photoSrc} alt="" aria-hidden="true"
      loading="lazy" decoding="async" referrerPolicy="no-referrer" />}
    <img key={displayedPhoto} src={photoSrc} className="poster-photo" alt=""
      width={eventPhoto ? media.width : undefined} height={eventPhoto ? media.height : undefined} loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined} referrerPolicy="no-referrer" decoding="async"
      onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
        if (eventPhoto && !media.portrait && naturalHeight > naturalWidth) setPortraitPhoto(displayedPhoto);
      }}
      onError={() => setFailedPhotos((current) => [...current, displayedPhoto])} />
    {category && !eventPhoto && <span className="poster-caption">Фото площадки</span>}
  </div>;
}

function Logo() {
  return <a className="logo" href={routeUrl('/')} aria-label="День в городе, главная">
    <img src={pathPrefix + '/brand.svg'} alt="" width="40" height="40" /><span>день <span>в городе</span></span>
  </a>;
}

function Header({ categories, count, activeCategory }) {
  const categoryNav = useRef(null);
  const [darkTheme, setDarkTheme] = useState(() => document.documentElement.dataset.theme === 'dark');
  const catalog = path === '/catalog';
  const allEventsSelected = path === '/' || (catalog && !activeCategory);

  function toggleTheme() {
    const theme = darkTheme ? 'light' : 'dark';
    const root = document.documentElement;
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--paper').trim());
    setDarkTheme(theme === 'dark');
    try {
      localStorage.setItem('den-v-gorode-theme', theme);
    } catch {
      // The selected theme still applies until the page is reloaded.
    }
  }

  useEffect(() => {
    const nav = categoryNav.current;
    const currentLink = nav.querySelector('[aria-current]');
    if (!currentLink) return;
    const { left, right } = currentLink.getBoundingClientRect();
    const bounds = nav.getBoundingClientRect();
    if (left < bounds.left || right > bounds.right) {
      nav.scrollLeft += (left + right - bounds.left - bounds.right) / 2;
    }
  }, [activeCategory, categories]);

  return <header className="site-header">
    <div className="wrap topbar">
      <Logo />
      <span className="city"><MapPin size={17} aria-hidden="true" />Рязань</span>
      <form className="search" role="search" action={routeUrl('/catalog')}>
        <input name="q" defaultValue={params.get('q') || ''} type="search" aria-label="Поиск событий и площадок" placeholder="События и площадки" />
        <button className="search-submit" type="submit" aria-label="Найти события"><Search size={20} aria-hidden="true" /></button>
      </form>
      <nav className="tools" aria-label="Разделы">
        <button className="tool" type="button" aria-label="Тёмная тема" aria-pressed={darkTheme}
          title={darkTheme ? 'Включить светлую тему' : 'Включить тёмную тему'} onClick={toggleTheme}>
          {darkTheme ? <Sun size={21} aria-hidden="true" /> : <Moon size={21} aria-hidden="true" />}
        </button>
        <a className={path === '/calendar' ? 'tool current' : 'tool'} href={routeUrl('/calendar')} aria-current={path === '/calendar' ? 'page' : undefined}
          aria-label="Календарь" title="Календарь"><CalendarDays size={21} aria-hidden="true" /></a>
        <a className={path === '/saved' ? 'tool current' : 'tool'} href={routeUrl('/saved')} aria-current={path === '/saved' ? 'page' : undefined}
          aria-label={'Избранное' + (count ? ', событий: ' + count : '')} title="Избранное">
          <Heart size={22} aria-hidden="true" />{count > 0 && <span className="counter" aria-hidden="true">{count}</span>}
        </a>
      </nav>
    </div>
    <nav ref={categoryNav} className="wrap categories horizontal-nav" aria-label="Категории мероприятий">
      <a className={allEventsSelected ? 'selected' : ''} href={routeUrl('/catalog')}
        aria-current={catalog && allEventsSelected ? 'page' : undefined}>Все события</a>
      {categories.map(({ id, label: name }) => {
        const Icon = icons[id] || Ticket;
        const selected = catalog && activeCategory === id;
        return <a key={id} className={selected ? 'selected' : ''} aria-current={selected ? 'page' : undefined} href={catalogUrl({ category: id })}>
          <Icon size={17} aria-hidden="true" />{name}
        </a>;
      })}
      <a className={path === '/venues' ? 'selected' : ''} href={routeUrl('/venues')} aria-current={path === '/venues' ? 'page' : undefined}><MapPin size={17} aria-hidden="true" />Площадки</a>
    </nav>
  </header>;
}

function Footer({ categories, today }) {
  return <footer className="site-footer">
    <div className="wrap">
      <div className="footer-main">
        <div className="footer-brand">
          <Logo />
          <p>Городская афиша Рязани</p>
        </div>
        <nav className="footer-nav" aria-label="Разделы в подвале">
          <h2>Разделы</h2>
          <ul>
            <li><a href={routeUrl('/catalog')}>Все события</a></li>
            <li><a href={routeUrl('/calendar')}>Календарь</a></li>
            <li><a href={routeUrl('/venues')}>Площадки</a></li>
            <li><a href={routeUrl('/saved')}>Избранное</a></li>
            <li><a href={catalogUrl({ free: '1' })}>Бесплатные события</a></li>
          </ul>
        </nav>
        {categories.length > 0 && <nav className="footer-nav" aria-label="Категории в подвале">
          <h2>Категории</h2>
          <ul className="footer-categories">
            {categories.map(({ id, label }) => <li key={id}><a href={catalogUrl({ category: id })}>{label}</a></li>)}
          </ul>
        </nav>}
      </div>
      <p className="footer-bottom">© {today.slice(0, 4)} День в городе</p>
    </div>
  </footer>;
}

function DateStrip({ events, today }) {
  const eventDays = new Set(events.map((event) => event.date));
  return <nav className="date-strip horizontal-nav" aria-label="Быстрый выбор даты">
    <a className="date-tile all-days active" href={routeUrl('/catalog')}><CalendarDays size={18} aria-hidden="true" />Все даты</a>
    {Array.from({ length: 7 }, (_, index) => {
      const key = offsetDate(index, today);
      const hasEvents = eventDays.has(key);
      return <a key={key} className="date-tile" href={catalogUrl({ date: key })} aria-label={dayLabel(key)}
        aria-description={hasEvents ? 'Есть события' : 'Событий нет'}>
        <strong>{Number(key.slice(-2))}</strong><span>{index === 0 ? 'сегодня' : weekdayFormat.format(date(key))}</span>
        {hasEvents && <i aria-hidden="true" />}
      </a>;
    })}
    <a className="date-tile calendar-link" href={routeUrl('/calendar')}><CalendarDays size={19} aria-hidden="true" /><span>Календарь</span></a>
  </nav>;
}

function SaveButton({ event, saved, toggle, large = false }) {
  const key = eventKey(event);
  const selected = saved.has(key);
  const action = (selected ? 'Убрать из избранного: ' : 'Сохранить в избранное: ') + eventTitle(event);
  return <button className={large ? 'button save-large' : 'save icon-button'} type="button" aria-pressed={selected}
    aria-label={large ? undefined : action} title={large ? undefined : action}
    onClick={() => toggle(key)}>
    <Heart size={21} fill={selected ? 'currentColor' : 'none'} aria-hidden="true" />{large && (selected ? 'В избранном' : 'В избранное')}
  </button>;
}

function EventGrid({ events, saved, toggle, day, venue, weekend = false, pushkin = false }) {
  const portraitGrid = events.length > 0 && events.every((event) => event.category === 'film' || event.media?.portrait);
  const mixedPosters = !portraitGrid && events.some(({ category }) => category === 'film');
  const gridClass = 'event-grid' + (portraitGrid ? ' portrait-grid' : '') + (mixedPosters ? ' mixed-media-grid' : '');
  return <div className={gridClass}>{events.map((event) => (
    <article className="event-card" key={event.key}>
      <a className="card-content" href={eventPageUrl(event, { day: weekend ? event.date : day, venue, pushkin })} aria-labelledby={'title-' + event.id}>
        <div className="card-image">
          <Poster media={event.media} venueId={event.venue_id} category={event.category} backdrop={mixedPosters} />
          {event.age >= 0 && <span className="age-badge">{event.age}+</span>}
        </div>
        <div className="card-meta"><span>{event.categoryName}</span><span><time dateTime={eventDateTime(event)}>{dayLabel(event.date)}, {event.time}</time></span>
          {event.sessions.length > 1 && <span>{event.category === 'film' ? sessionLabel(event.sessions.length) : 'Расписание'}</span>}
          {event.pushkinCard && <span className="pushkin-tag">Пушкинская карта</span>}</div>
        <h3 id={'title-' + event.id}>{eventTitle(event)}</h3>
        {event.past && <span className="past-event">Прошло</span>}
        <div className="card-bottom">
          <span>{event.category === 'film' ? filmVenues(event.sessions) : event.venueName}</span>
          <strong>{event.category === 'film' ? filmPrice(event.sessions) : eventPrice(event)}</strong>
        </div>
      </a>
      <SaveButton event={event} saved={saved} toggle={toggle} />
    </article>
  ))}</div>;
}

function Home({ events, saved, toggle, today }) {
  const upcoming = events.filter((event) => event.date >= today);
  const programs = groupEvents(upcoming);
  const categories = [...new Set(programs.map((event) => event.category))];
  const firstInCategory = (category) => programs.find((event) => event.category === category && event.media) ??
    programs.find((event) => event.category === category);
  const highlights = categories.slice(0, 3).map(firstInCategory);
  const [featured, ...previews] = highlights;
  const featuredKeys = new Set(highlights.map((event) => event.key));
  const otherEvents = [];
  for (const event of [...categories.slice(3).map(firstInCategory), ...programs]) {
    if (featuredKeys.has(event.key)) continue;
    otherEvents.push(event);
    featuredKeys.add(event.key);
    if (otherEvents.length === 12) break;
  }
  return <>
    <section className="home-intro">
      <div className="intro-row">
        <div>
          <h1>Куда сходить в Рязани</h1>
          <p>Концерты, выставки, спектакли и другие события города</p>
        </div>
        <a className="button quiet free-link" href={catalogUrl({ free: '1' })}><Ticket size={18} aria-hidden="true" />Бесплатные события</a>
      </div>
      <DateStrip events={upcoming} today={today} />
    </section>
    {featured && <section className={'showcase' + (previews.length ? ' with-previews' : '')} aria-label="В центре внимания">
      <a className="feature" href={routeUrl('/event/' + featured.id)} aria-labelledby="feature-title">
        <div className="feature-art"><Poster media={featured.media} venueId={featured.venue_id} category={featured.category} priority /></div>
        <div className="feature-copy">
          <p className="feature-label"><Sparkles size={15} aria-hidden="true" /> В центре внимания</p>
          <div>
            <h2 id="feature-title">{eventTitle(featured)}</h2>
            <p className="feature-subtitle">{featured.subtitle}</p>
          </div>
          <p className="feature-date">{dayLabel(featured.date)} · {featured.time} · {featured.category === 'film' ? filmVenues(featured.sessions) : featured.venueName}</p>
          <span className="button primary">Подробнее о событии</span>
        </div>
        {featured.age >= 0 && <span className="age-badge">{featured.age}+</span>}
      </a>
      {previews.length > 0 && <div className="feature-previews">
        {previews.map((event) => <a className="preview-card" key={event.id} href={routeUrl('/event/' + event.id)}>
          <Poster media={event.media} venueId={event.venue_id} category={event.category} />
          <div className="preview-copy">
            <p className="preview-category">{event.categoryName}</p>
            <h3>{eventTitle(event)}</h3>
            <p className="preview-date">{dayLabel(event.date)} · {event.time}</p>
          </div>
        </a>)}
      </div>}
    </section>}
    {otherEvents.length > 0 && <section className="listing">
      <div className="section-heading"><h2>Ближайшие события</h2><a className="button quiet" href={routeUrl('/catalog')}>Все события</a></div>
      <EventGrid events={otherEvents} saved={saved} toggle={toggle} />
    </section>}
    {!upcoming.length && <Empty title="Пока нет ближайших событий" text="Все опубликованные события можно посмотреть в каталоге." href={routeUrl('/catalog')} action="Открыть каталог" />}
  </>;
}

function Empty({ icon: Icon = Search, title, text, href, action }) {
  return <div className="empty">
    <Icon size={29} strokeWidth={1.6} /><h2>{title}</h2><p>{text}</p>
    {href && <a className="button primary" href={href}>{action}</a>}
  </div>;
}

function StatusPage({ code }) {
  const forbidden = code === 403;
  const title = forbidden ? 'Доступ запрещён' : 'Страница не найдена';
  useEffect(() => { document.title = code + ' — ' + title + ' · День в городе'; }, [code, title]);
  return <section className="status-page" aria-labelledby="status-title">
    <p className="status-code">{code}</p>
    <h1 id="status-title">{title}</h1>
    <p>{forbidden ? 'Эта страница недоступна. Вы можете вернуться к афише.' : 'Проверьте адрес или вернитесь к афише.'}</p>
    <a className="button primary" href={routeUrl('/')}>На главную</a>
  </section>;
}

function Catalog({ events, categories, venues, category, setCategory, saved, toggle, today }) {
  const [query, setQuery] = useState(params.get('q') || '');
  const [day, setDay] = useState(() => validateDay(params.get('date')));
  const [period, setPeriod] = useState(() => !day && Object.hasOwn(dateShortcuts, params.get('when')) ? params.get('when') : '');
  const [venue, setVenue] = useState(() => venues.find(({ id }) => id === params.get('venue'))?.id ?? '');
  const [free, setFree] = useState(params.get('free') === '1');
  const [pushkin, setPushkin] = useState(params.get('pushkin') === '1');
  const [includePast, setIncludePast] = useState(params.get('past') === '1');
  const search = query.trim();
  const dateRange = catalogDateRange(period, today);
  const chosenDay = day || (dateRange.from === dateRange.through ? dateRange.from : '') || '';
  const hasFilters = search || category || day || period || venue || free || pushkin || includePast;
  const matches = filterEvents(events, { query: search, category, day, venue, free, pushkin, ...dateRange });
  const upcoming = matches.filter((event) => !event.past);
  const archive = matches.filter((event) => event.past).reverse();
  const showArchive = includePast || Boolean(day && day < today);
  const visible = groupEvents(showArchive ? [...upcoming, ...archive] : upcoming);
  const visibleKeys = new Set(visible.map((event) => event.key));
  const archived = showArchive ? [] : groupEvents(archive).filter((event) => !visibleKeys.has(event.key));
  const emptyState = pushkin ? {
    title: 'Событий по Пушкинской карте не найдено',
    text: 'Для выбранных условий пока нет подтверждённых событий.',
    href: search || category || day || period || venue || free ? catalogUrl({ pushkin: '1' }) : undefined,
    action: 'Все события по Пушкинской карте',
  } : { title: 'Событий не найдено', text: 'Попробуйте изменить запрос, дату или категорию.' };

  useEffect(() => {
    history.replaceState(null, '', catalogUrl({
      q: search, category, date: day, when: period, venue, free: free ? '1' : '',
      pushkin: pushkin ? '1' : '', past: includePast ? '1' : '',
    }));
  }, [search, category, day, period, venue, free, pushkin, includePast]);

  function reset() {
    setQuery(''); setCategory(''); setDay(''); setPeriod(''); setVenue(''); setFree(false); setPushkin(false); setIncludePast(false);
  }

  return <section className="inner-page">
    <h1>{categories.find(({ id }) => id === category)?.label ?? 'Все события'}<span className="title-dot">.</span></h1>
    <form className="filters" onSubmit={(event) => event.preventDefault()}>
      <div className="quick-dates" role="group" aria-label="Быстрый выбор даты">
        {Object.entries(dateShortcuts).map(([id, label]) => <button key={id} type="button" className="button quiet"
          aria-pressed={period === id} onClick={() => { setDay(''); setPeriod(period === id ? '' : id); }}>{label}</button>)}
      </div>
      <label>Поиск<input type="search" value={query} placeholder="Название или площадка" onChange={(event) => setQuery(event.target.value)} /></label>
      <label><span id="category-label">Категория</span><select aria-labelledby="category-label" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Все категории</option>
        {categories.map(({ id, label: name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Дата<input type="date" value={chosenDay} onChange={(event) => { setPeriod(''); setDay(validateDay(event.target.value)); }} /></label>
      <label><span id="venue-label">Площадка</span><select aria-labelledby="venue-label" value={venue} onChange={(event) => setVenue(event.target.value)}><option value="">Все площадки</option>
        {venues.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={free} onChange={(event) => setFree(event.target.checked)} />Бесплатно</label>
      <label className="check"><input type="checkbox" checked={pushkin} onChange={(event) => setPushkin(event.target.checked)} />Пушкинская карта</label>
      <label className="check"><input type="checkbox" checked={includePast} onChange={(event) => setIncludePast(event.target.checked)} />Включить прошедшие</label>
      {hasFilters && <button className="button quiet reset" type="button" onClick={reset}><X size={16} />Сбросить</button>}
    </form>
    <p className="results" aria-live="polite">Найдено событий: {visible.length}</p>
    {visible.length ? <EventGrid events={visible} saved={saved} toggle={toggle} day={chosenDay} venue={venue} weekend={period === 'weekend'} pushkin={pushkin} />
      : <Empty {...emptyState} />}
    {!showArchive && hasFilters && archived.length > 0 && <details className="catalog-archive">
      <summary>Прошедшие события ({archived.length})</summary>
      <EventGrid events={archived} saved={saved} toggle={toggle} day={day} venue={venue} pushkin={pushkin} />
    </details>}
  </section>;
}

function Calendar({ events, saved, toggle, today }) {
  const [pickedDay, selectDay] = useState('');
  const [pickedMonth, selectMonth] = useState('');
  const day = pickedDay || today;
  const month = pickedMonth || day.slice(0, 7) + '-01';
  const first = date(month);
  const padding = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const dayEvents = groupEvents(events.filter((event) => event.date === day));
  const eventDays = new Set(events.map((event) => event.date));
  function shiftMonth(step) {
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + step);
    const key = dateKey(next);
    selectMonth(key);
    selectDay(key);
  }
  return <section className="inner-page">
    <h1>Календарь<span className="title-dot">.</span></h1>
    <div className="calendar">
      <div className="calendar-bar">
        <h2>{monthFormat.format(first)}</h2>
        <div><button type="button" className="icon-button" aria-label="Предыдущий месяц" onClick={() => shiftMonth(-1)}><ChevronLeft /></button>
          <button type="button" className="icon-button" aria-label="Следующий месяц" onClick={() => shiftMonth(1)}><ChevronRight /></button></div>
      </div>
      <div className="month-grid">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((name) => <span className="weekday" key={name}>{name}</span>)}
        {Array.from({ length: padding }, (_, index) => <span key={index} />)}
        {Array.from({ length: days }, (_, index) => {
          const key = offsetDate(index, month);
          return <button type="button" key={key} className="month-day" aria-pressed={day === key} aria-label={dayLabel(key) + (eventDays.has(key) ? ', есть события' : '')}
            onClick={() => selectDay(key)}>{index + 1}{eventDays.has(key) && <i />}</button>;
        })}
      </div>
    </div>
    <div className="section-heading calendar-events"><h2>События на {dayLabel(day)}</h2></div>
    {dayEvents.length ? <EventGrid events={dayEvents} saved={saved} toggle={toggle} day={day} />
      : <Empty icon={CalendarDays} title="На этот день событий нет" text="Дни с событиями отмечены точкой." />}
  </section>;
}

function VenueList({ venues, events }) {
  return <section className="inner-page">
    <h1>Площадки<span className="title-dot">.</span></h1>
    <p className="page-copy">Кинотеатры, театры, музеи и другие площадки Рязани.</p>
    <div className="event-grid">
      {venues.map((venue) => {
        const venueEvents = events.filter((event) => event.venue_id === venue.id);
        const upcoming = groupEvents(venueEvents.filter((event) => !event.past)).length;
        const past = upcoming ? 0 : groupEvents(venueEvents).length;
        let action = 'Смотреть расписание';
        if (upcoming) action = `События площадки (${upcoming})`;
        else if (past) action = `Прошедшие события (${past})`;

        return <article className="venue-card event-card" key={venue.id}>
          <div className="card-content">
            <div className="card-image"><Poster venueId={venue.id} /></div>
            <p className="card-meta">{venue.type}</p>
            <h3 id={'venue-' + venue.id}>{venue.name}</h3>
            <div className="venue-location">
              <p>{venue.description}</p>
              <VenueMapLink name={venue.name} address={venue.description} />
            </div>
            <a className="button quiet venue-schedule-link" href={catalogUrl({ venue: venue.id, past: past ? '1' : '' })}
              aria-describedby={'venue-' + venue.id}>{action}</a>
          </div>
        </article>;
      })}
    </div>
  </section>;
}

function ScheduleDays({ sessions }) {
  const days = new Map();
  for (const session of sessions) {
    if (!days.has(session.date)) days.set(session.date, []);
    days.get(session.date).push(session);
  }
  return [...days].map(([day, slots]) => <div className="schedule-day" key={day}>
    <h3><time dateTime={day}>{dayLabel(day)}</time></h3>
    <ul className="schedule-slots">{slots.map((slot) => <li key={slot.id}>
      <time dateTime={eventDateTime(slot)}>{slot.time}</time>
      {slot.category === 'film' && slot.subtitle && <span>{slot.subtitle}</span>}
      <span>{eventPrice(slot)}</span>
      {slot.pushkinCard && <span>Пушкинская карта</span>}
      {!slot.past && slot.source_url && <a href={slot.source_url} target="_blank" rel="noreferrer"
        aria-label={`Анонс на ${dayLabel(day)}, ${slot.time}${slot.category === 'film' && slot.subtitle ? ', ' + slot.subtitle : ''}`}>Анонс</a>}
    </li>)}</ul>
  </div>);
}

function EventDetail({ event, sessions, saved, toggle }) {
  const [pickedPushkin, setPickedPushkin] = useState(params.get('pushkin') === '1');
  const upcoming = sessions.filter((slot) => !slot.past);
  const archive = sessions.filter((slot) => slot.past);
  const media = event.media ?? sessions.find((slot) => slot.media)?.media;
  if (event.category === 'film') {
    const confirmed = sessions.filter((slot) => slot.pushkinCard);
    const pushkinOnly = pickedPushkin && confirmed.length > 0;
    const displayedSessions = pushkinOnly ? confirmed : sessions;
    const displayedUpcoming = displayedSessions.filter((slot) => !slot.past);
    const active = displayedUpcoming.length ? displayedUpcoming : displayedSessions;
    const back = catalogUrl({ category: 'film', date: params.get('date'), venue: params.get('venue'), pushkin: pushkinOnly ? '1' : '' });
    return <article className="inner-page detail film-detail">
      <a href={back} className="back"><ArrowLeft size={17} /> Все фильмы</a>
      <div className="detail-grid">
        <div className="detail-copy">
          <div className="detail-meta"><span>{event.categoryName}</span>{event.age >= 0 && <span>{event.age}+</span>}{!upcoming.length && <span>Прошло</span>}
            {event.pushkinCard && <span className="pushkin-tag">Пушкинская карта</span>}</div>
          <h1>{eventTitle(event)}</h1>
          <p className="page-copy">{filmVenues(active)} · {filmPrice(active)}</p>
          <div className="detail-actions film-detail-actions">
            <a className="button primary" href="#film-schedule">Выбрать сеанс</a>
            <SaveButton event={event} saved={saved} toggle={toggle} large />
          </div>
        </div>
        <div className="detail-visual">
          <Poster media={media} venueId={event.venue_id} category={event.category} className="detail-poster" priority />
        </div>
      </div>
      <FilmSchedule sessions={displayedSessions} initialDate={params.get('date')} initialVenue={params.get('venue')}
        pushkinOnly={pushkinOnly} setPushkinOnly={confirmed.length ? setPickedPushkin : undefined} eventPrice={eventPrice} />
      <section className="about-event"><h2>О фильме</h2><p>{event.description}</p></section>
    </article>;
  }
  return <article className="inner-page detail">
    <a href={routeUrl('/catalog')} className="back"><ArrowLeft size={17} /> Все события</a>
    <div className="detail-grid">
      <div className="detail-copy">
        <div className="detail-meta"><span>{event.categoryName}</span>{event.age >= 0 && <span>{event.age}+</span>}{event.past && <span>Прошло</span>}
          {event.pushkinCard && <span className="pushkin-tag">Пушкинская карта</span>}</div>
        <h1>{event.title}</h1>
        {event.subtitle && <p className="page-copy">{event.subtitle}</p>}
        <dl className="detail-info">
          <div><dt><CalendarDays size={18} /> Дата и время</dt><dd>{dayLabel(event.date)}, {event.time}</dd></div>
          <div className="detail-venue"><dt><MapPin size={18} /> Площадка</dt><dd>
            <a href={catalogUrl({ venue: event.venue_id })}>{event.venueName}</a>
            {event.source_url && <span className="venue-address">{event.venueDescription}</span>}
            <VenueMapLink name={event.venueName} address={event.venueDescription} />
          </dd></div>
          <div><dt><Ticket size={18} /> Стоимость</dt><dd>{eventPrice(event)}</dd></div>
        </dl>
        <div className="detail-actions">
          <SaveButton event={event} saved={saved} toggle={toggle} large />
          {event.source_url && <a className="button primary" href={event.source_url} target="_blank" rel="noreferrer">Анонс у источника</a>}
        </div>
      </div>
      <div className="detail-visual">
        <Poster media={media} venueId={event.venue_id} category={event.category} className="detail-poster" priority />
      </div>
      <div className="about-event">
        {sessions.length > 1 && <section className="event-schedule" aria-labelledby="schedule-title">
          <h2 id="schedule-title">Расписание</h2>
          <ScheduleDays sessions={upcoming.length ? upcoming : archive} />
          {upcoming.length > 0 && archive.length > 0 && <details className="catalog-archive">
            <summary>Прошедшие даты</summary>
            <ScheduleDays sessions={archive} />
          </details>}
        </section>}
        <section><h2>О событии</h2><p>{event.description}</p></section>
      </div>
    </div>
  </article>;
}

const storageKey = 'vyhod-favorites';

function App() {
  const [catalog, setCatalog] = useState();
  const [today, setToday] = useState(() => moscowDay());
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState(params.get('category') || '');
  const [saved, setSaved] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    let previousResponse;
    let previousDay;
    async function loadCatalog() {
      if (loading) return;
      loading = true;
      const day = moscowDay();
      setToday(day);
      try {
        const response = await fetch(catalogEndpoint, {
          cache: 'no-cache',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok) throw new Error('Catalog unavailable');
        const body = await response.text();
        if (body === previousResponse && day === previousDay) return;
        const { categories, venues, events } = JSON.parse(body);
        const categoryNames = new Map(categories.map((category) => [category.id, category.label]));
        const venuesById = new Map(venues.map((venue) => [venue.id, venue]));
        const catalogEvents = withFilmKeys(events.map((event) => {
          const venue = venuesById.get(event.venue_id);
          const remotePhoto = event.image_url && (event.category === 'film'
            ? { file: event.image_url, width: 400, height: 600, portrait: true } : { file: event.image_url });
          const linkedPoster = postersBySource[event.source_url];
          const media = eventPhotos[event.id] ?? photosByUrl.get(event.image_url) ??
            (linkedPoster ? { file: linkedPoster, portrait: event.category === 'film' } : remotePhoto);
          const date = event.scheduled_date || offsetDate(event.day_offset, day);
          const checkout = event.venue_id === 'formula-kino' && pushkinScreenings[kinoafishaFilmId(event)]?.[date]?.[event.time];
          const pushkinBooking = checkout
            ? 'https://kinoteatr.ru/raspisanie-kinoteatrov/rjazan/viktoria-plaza/?' + new URLSearchParams({ date, openWidget: checkout })
            : '';
          return { ...event, date, past: date < day, categoryName: categoryNames.get(event.category),
            venueName: venue.name, venueDescription: venue.description, media, pushkinBooking,
            pushkinCard: Boolean(pushkinBooking) || pushkinEvents[event.source_url] === true };
        }));
        previousResponse = body;
        previousDay = day;
        const keysById = new Map(catalogEvents.map((event) => [event.id, eventKey(event)]));
        const filmKeysByLegacyKey = new Map();
        for (const event of catalogEvents.filter(({ category }) => category === 'film')) {
          const legacyKey = legacyEventKey(event);
          if (!filmKeysByLegacyKey.has(legacyKey)) filmKeysByLegacyKey.set(legacyKey, new Set());
          filmKeysByLegacyKey.get(legacyKey).add(eventKey(event));
        }
        setSaved((current) => [...current].some((id) => keysById.has(id) || filmKeysByLegacyKey.has(id))
          ? new Set([...current].flatMap((id) => [...(filmKeysByLegacyKey.get(id) ?? [keysById.get(id) ?? id])])) : current);
        setCatalog({ categories, venues, events: catalogEvents });
        setFailed(false);
      } catch {
        if (!controller.signal.aborted && previousResponse === undefined) setFailed(true);
      } finally {
        loading = false;
      }
    }
    const refreshVisible = () => { if (!document.hidden) void loadCatalog(); };
    void loadCatalog();
    const timer = setInterval(refreshVisible, 3 * 60 * 1000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisible);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify([...saved])); } catch { /* The current tab still retains the selection. */ }
  }, [saved]);

  function toggle(key) {
    setSaved((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const activeCategory = catalog?.categories.some(({ id }) => id === category) ? category : '';
  const savedSessions = catalog?.events.filter((event) => saved.has(eventKey(event))) ?? [];
  const savedEvents = groupEvents([...savedSessions.filter((event) => !event.past), ...savedSessions.filter((event) => event.past).reverse()]);
  let content;
  if (path === '/403') {
    content = <StatusPage code={403} />;
  } else if (!pages.has(path) && !path.startsWith('/event/')) {
    content = <StatusPage code={404} />;
  } else if (failed) {
    content = <Empty title="Не удалось загрузить афишу" text="Обновите страницу, чтобы повторить попытку." href={location.href} action="Обновить страницу" />;
  } else if (!catalog) {
    content = <p className="loading" role="status">Загружаем события…</p>;
  } else {
    const { categories, venues, events } = catalog;
    const props = { categories, events, venues, saved, toggle, today };
    const event = events.find((item) => path === '/event/' + item.id);
    if (path === '/') content = <Home {...props} />;
    else if (path === '/catalog') content = <Catalog {...props} category={activeCategory} setCategory={setCategory} />;
    else if (path === '/calendar') content = <Calendar {...props} />;
    else if (path === '/venues') content = <VenueList {...props} />;
    else if (event) {
      const sessions = deduplicateFilmSessions(events.filter((item) => eventKey(item) === eventKey(event)));
      content = <EventDetail event={event} sessions={sessions} saved={saved} toggle={toggle} />;
    }
    else if (path === '/saved') content = <section className="inner-page">
      <h1>Избранное<span className="title-dot">.</span></h1>
      {savedEvents.length ? <EventGrid events={savedEvents} saved={saved} toggle={toggle} /> :
        <Empty icon={Heart} title="Пока ничего не сохранено" text="Нажмите на сердце рядом с событием, и оно появится здесь." href={routeUrl('/catalog')} action="Открыть каталог" />}
    </section>;
    else content = <StatusPage code={404} />;
  }

  return <>
    <a className="skip-link" href="#main">К содержимому</a>
    <Header categories={catalog?.categories ?? []} count={savedEvents.length} activeCategory={activeCategory} />
    <main className="wrap" id="main">{content}</main>
    <Footer categories={catalog?.categories ?? []} today={today} />
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
