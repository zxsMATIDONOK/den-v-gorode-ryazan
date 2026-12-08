import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Clapperboard,
  Heart, Image, MapPin, Mic2, Palette, Search, Sparkles, Theater, Ticket, X,
} from 'lucide-react';
import { filterEvents, validateDay } from './filters.js';
import eventPhotos from './event-photos.json';
import './style.css';
import './navigation.css';

const icons = { music: Mic2, theatre: Theater, art: Image, film: Clapperboard, workshop: Palette, city: Sparkles, family: BookOpen, show: Sparkles };
const pathPrefix = import.meta.env.BASE_URL.slice(0, -1);
const path = location.pathname.slice(pathPrefix.length).replace(/\/(?:index\.html)?$/, '') || '/';
const routeUrl = (route) => pathPrefix + route + (pathPrefix && route !== '/' ? '/' : '');
const pages = new Set(['/', '/catalog', '/calendar', '/venues', '/saved']);
const params = new URLSearchParams(location.search);
const currentDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
const date = (key) => new Date(key + 'T12:00:00Z');
const dateKey = (value) => value.toISOString().slice(0, 10);
const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = (key) => dayFormat.format(date(key));
const price = (value) => value ? value.toLocaleString('ru-RU') + ' ₽' : 'Бесплатно';
const eventPrice = (event) => event.price_label || (event.price < 0 ? 'Цена не указана' : price(event.price));
const catalogUrl = (values = {}) => {
  const search = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
  return routeUrl('/catalog') + (search.size ? '?' + search : '');
};

function offsetDate(days, key = currentDay) {
  const value = date(key);
  value.setUTCDate(value.getUTCDate() + days);
  return dateKey(value);
}

function Poster({ image, media, className = '', priority = false, labelIllustration = false }) {
  const photo = media?.file;
  const [failedPhoto, setFailedPhoto] = useState(null);
  const showPhoto = photo && photo !== failedPhoto;
  const photoClass = showPhoto ? (media.portrait ? ' has-photo portrait-photo' : ' has-photo') : '';
  return <div className={'poster ' + className + photoClass}
    style={{ '--col': image % 2, '--row': Math.floor(image / 2) }}>
    {showPhoto && <img src={pathPrefix + photo} className="poster-photo" alt="" width={media.width} height={media.height} loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined} decoding="async" onError={() => setFailedPhoto(photo)} />}
    {labelIllustration && !showPhoto && <span className="card-badge">Иллюстрация</span>}
  </div>;
}

function Logo() {
  return <a className="logo" href={routeUrl('/')} aria-label="День в городе, главная">
    <img src={pathPrefix + '/brand.svg'} alt="" width="40" height="40" /><span>день <span>в городе</span></span>
  </a>;
}

function Header({ categories, count, activeCategory }) {
  const categoryNav = useRef(null);
  const catalog = path === '/catalog';
  const allEventsSelected = path === '/' || (catalog && !activeCategory);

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

function Footer({ categories }) {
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
      <p className="footer-bottom">© {currentDay.slice(0, 4)} День в городе</p>
    </div>
  </footer>;
}

function DateStrip({ events }) {
  const eventDays = new Set(events.map((event) => event.date));
  return <nav className="date-strip horizontal-nav" aria-label="Быстрый выбор даты">
    <a className="date-tile all-days active" href={routeUrl('/catalog')}><CalendarDays size={18} aria-hidden="true" />Все даты</a>
    {Array.from({ length: 7 }, (_, index) => {
      const key = offsetDate(index);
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
  const selected = saved.has(event.id);
  const action = (selected ? 'Убрать из избранного: ' : 'Сохранить в избранное: ') + event.title;
  return <button className={large ? 'button save-large' : 'save icon-button'} type="button" aria-pressed={selected}
    aria-label={large ? undefined : action} title={large ? undefined : action}
    onClick={() => toggle(event.id)}>
    <Heart size={21} fill={selected ? 'currentColor' : 'none'} aria-hidden="true" />{large && (selected ? 'В избранном' : 'В избранное')}
  </button>;
}

function EventGrid({ events, saved, toggle }) {
  const portraitGrid = events.length > 0 && events.every((event) => event.media?.portrait);
  return <div className={portraitGrid ? 'event-grid portrait-grid' : 'event-grid'}>{events.map((event) => (
    <article className="event-card" key={event.id}>
      <a className="card-content" href={routeUrl('/event/' + event.id)} aria-labelledby={'title-' + event.id}>
        <div className="card-image">
          <Poster image={event.image} media={event.media} />
          {event.age >= 0 && <span className="age-badge">{event.age}+</span>}
        </div>
        <div className="card-meta"><span>{event.categoryName}</span><span><time dateTime={event.date + 'T' + event.time + '+03:00'}>{dayLabel(event.date)}, {event.time}</time></span></div>
        <h3 id={'title-' + event.id}>{event.title}</h3>
        <div className="card-bottom"><span>{event.venueName}</span><strong>{eventPrice(event)}</strong></div>
      </a>
      <SaveButton event={event} saved={saved} toggle={toggle} />
    </article>
  ))}</div>;
}

function Home({ events, saved, toggle }) {
  const upcoming = events.filter((event) => event.date >= currentDay);
  const highlights = [...new Set(upcoming.map((event) => event.category))]
    .slice(0, 3).map((category) => upcoming.find((event) => event.category === category));
  const [featured, ...previews] = highlights;
  const otherEvents = upcoming.filter((event) => !highlights.includes(event));
  return <>
    <section className="home-intro">
      <div className="intro-row">
        <div>
          <h1>Куда сходить в Рязани</h1>
          <p>Концерты, выставки, спектакли и другие события города</p>
        </div>
        <a className="button quiet free-link" href={catalogUrl({ free: '1' })}><Ticket size={18} aria-hidden="true" />Бесплатные события</a>
      </div>
      <DateStrip events={events} />
    </section>
    {featured && <section className={'showcase' + (previews.length ? ' with-previews' : '')} aria-label="В центре внимания">
      <a className="feature" href={routeUrl('/event/' + featured.id)} aria-labelledby="feature-title">
        <div className="feature-art"><Poster image={featured.image} media={featured.media} priority /></div>
        <div className="feature-copy">
          <p className="feature-label"><Sparkles size={15} aria-hidden="true" /> В центре внимания</p>
          <div>
            <h2 id="feature-title">{featured.title}</h2>
            <p className="feature-subtitle">{featured.subtitle}</p>
          </div>
          <p className="feature-date">{dayLabel(featured.date)} · {featured.time} · {featured.venueName}</p>
          <span className="button primary">Подробнее о событии</span>
        </div>
        {featured.age >= 0 && <span className="age-badge">{featured.age}+</span>}
      </a>
      {previews.length > 0 && <div className="feature-previews">
        {previews.map((event) => <a className="preview-card" key={event.id} href={routeUrl('/event/' + event.id)}>
          <Poster image={event.image} media={event.media} />
          <div className="preview-copy">
            <p className="preview-category">{event.categoryName}</p>
            <h3>{event.title}</h3>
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

function Catalog({ events, categories, venues, category, setCategory, saved, toggle }) {
  const [query, setQuery] = useState(params.get('q') || '');
  const [day, setDay] = useState(() => validateDay(params.get('date')));
  const [venue, setVenue] = useState(() => venues.find(({ id }) => id === params.get('venue'))?.id ?? '');
  const [free, setFree] = useState(params.get('free') === '1');
  const search = query.trim();
  const hasFilters = search || category || day || venue || free;
  const matches = filterEvents(events, { query: search, category, day, venue, free });

  useEffect(() => {
    history.replaceState(null, '', catalogUrl({ q: search, category, date: day, venue, free: free ? '1' : '' }));
  }, [search, category, day, venue, free]);

  function reset() {
    setQuery(''); setCategory(''); setDay(''); setVenue(''); setFree(false);
  }

  return <section className="inner-page">
    <h1>Все события<span className="title-dot">.</span></h1>
    <form className="filters" onSubmit={(event) => event.preventDefault()}>
      <label>Поиск<input type="search" value={query} placeholder="Название или площадка" onChange={(event) => setQuery(event.target.value)} /></label>
      <label><span id="category-label">Категория</span><select aria-labelledby="category-label" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Все категории</option>
        {categories.map(({ id, label: name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Дата<input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
      <label><span id="venue-label">Площадка</span><select aria-labelledby="venue-label" value={venue} onChange={(event) => setVenue(event.target.value)}><option value="">Все площадки</option>
        {venues.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={free} onChange={(event) => setFree(event.target.checked)} />Бесплатно</label>
      {hasFilters && <button className="button quiet reset" type="button" onClick={reset}><X size={16} />Сбросить</button>}
    </form>
    <p className="results" aria-live="polite">Найдено событий: {matches.length}</p>
    {matches.length ? <EventGrid events={matches} saved={saved} toggle={toggle} />
      : <Empty title="Событий не найдено" text="Попробуйте изменить запрос, дату или категорию." />}
  </section>;
}

function Calendar({ events, saved, toggle }) {
  const [day, selectDay] = useState(currentDay);
  const [month, selectMonth] = useState(currentDay.slice(0, 7) + '-01');
  const first = date(month);
  const padding = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const dayEvents = events.filter((event) => event.date === day);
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
    {dayEvents.length ? <EventGrid events={dayEvents} saved={saved} toggle={toggle} />
      : <Empty icon={CalendarDays} title="На этот день событий нет" text="Дни с событиями отмечены точкой." />}
  </section>;
}

function VenueList({ venues, events }) {
  return <section className="inner-page">
    <h1>Площадки<span className="title-dot">.</span></h1>
    <p className="page-copy">Театры, галереи, киноклубы и пространства города.</p>
    <div className="event-grid">
      {venues.map((venue) => <article className="venue-card event-card" key={venue.id}>
        <a className="card-content" href={catalogUrl({ venue: venue.id })} aria-labelledby={'venue-' + venue.id}>
          <div className="card-image"><Poster image={venue.image} /></div>
          <p className="card-meta">{venue.type}</p>
          <h3 id={'venue-' + venue.id}>{venue.name}</h3>
          <p>{venue.description}</p>
          <span className="button quiet">События площадки ({events.filter((event) => event.venue_id === venue.id).length})</span>
        </a>
      </article>)}
    </div>
  </section>;
}

function EventDetail({ event, saved, toggle }) {
  return <article className="inner-page detail">
    <a href={routeUrl('/catalog')} className="back"><ArrowLeft size={17} /> Все события</a>
    <div className="detail-grid">
      <div className="detail-copy">
        <div className="detail-meta"><span>{event.categoryName}</span>{event.age >= 0 && <span>{event.age}+</span>}</div>
        <h1>{event.title}</h1>
        <p className="page-copy">{event.subtitle}</p>
        <dl className="detail-info">
          <div><dt><CalendarDays size={18} /> Дата и время</dt><dd>{dayLabel(event.date)}, {event.time}</dd></div>
          <div className="detail-venue"><dt><MapPin size={18} /> Площадка</dt><dd>
            <a href={catalogUrl({ venue: event.venue_id })}>{event.venueName}</a>
            {event.source_url && <span className="venue-address">{event.venueDescription}</span>}
          </dd></div>
          <div><dt><Ticket size={18} /> Стоимость</dt><dd>{eventPrice(event)}</dd></div>
        </dl>
        <div className="detail-actions">
          <SaveButton event={event} saved={saved} toggle={toggle} large />
          {event.source_url && <a className="button primary" href={event.source_url} target="_blank" rel="noreferrer">Анонс у источника</a>}
        </div>
      </div>
      <div className="detail-visual">
        <Poster image={event.image} media={event.media} className="detail-poster" priority labelIllustration />
      </div>
      <section className="about-event"><h2>О событии</h2><p>{event.description}</p></section>
    </div>
  </article>;
}

const storageKey = 'vyhod-favorites';

function App() {
  const [catalog, setCatalog] = useState();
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
    fetch(pathPrefix ? pathPrefix + '/catalog.json' : '/api/catalog').then((response) => {
      if (!response.ok) throw new Error('Catalog unavailable');
      return response.json();
    }).then(({ categories, venues, events }) => {
      const categoryNames = new Map(categories.map((category) => [category.id, category.label]));
      const venuesById = new Map(venues.map((venue) => [venue.id, venue]));
      const catalogEvents = events.map((event) => {
        const venue = venuesById.get(event.venue_id);
        return { ...event, date: event.scheduled_date || offsetDate(event.day_offset), categoryName: categoryNames.get(event.category),
          venueName: venue.name, venueDescription: venue.description, media: eventPhotos[event.id] };
      });
      setCatalog({ categories, venues, events: catalogEvents });
    }).catch(() => setFailed(true));
  }, []);

  function toggle(id) {
    const next = new Set(saved);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSaved(next);
    try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch { /* The current tab still retains the selection. */ }
  }

  const activeCategory = catalog?.categories.some(({ id }) => id === category) ? category : '';
  const savedEvents = catalog?.events.filter(({ id }) => saved.has(id)) ?? [];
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
    const props = { categories, events, venues, saved, toggle };
    const event = events.find((item) => path === '/event/' + item.id);
    if (path === '/') content = <Home {...props} />;
    else if (path === '/catalog') content = <Catalog {...props} category={activeCategory} setCategory={setCategory} />;
    else if (path === '/calendar') content = <Calendar {...props} />;
    else if (path === '/venues') content = <VenueList {...props} />;
    else if (event) content = <EventDetail event={event} saved={saved} toggle={toggle} />;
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
    <Footer categories={catalog?.categories ?? []} />
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
