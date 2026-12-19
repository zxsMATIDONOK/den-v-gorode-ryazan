import React, { useEffect, useId, useRef, useState } from 'react';
import VenueMapLink from './VenueMapLink.jsx';
import './film-schedule.css';

const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const newDate = (date) => new Date(date + 'T12:00:00Z');

function sessionSource(slot) {
  const address = slot.pushkinBooking || slot.source_url;
  if (slot.past || !address) return null;
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function groupByCinema(slots) {
  const cinemas = new Map();
  for (const slot of slots) {
    if (!cinemas.has(slot.venue_id)) {
      cinemas.set(slot.venue_id, { venue: slot, formats: new Map() });
    }
    const { formats } = cinemas.get(slot.venue_id);
    const label = slot.subtitle?.trim() ?? '';
    const format = /^(?:[234]D|IMAX|4DX|D-BOX|SCREENX)(?:\b|\s|,)/i.test(label) ? label : '';
    const hall = /^зал\s+\S/i.test(label) ? label : '';
    if (!formats.has(format)) formats.set(format, new Map());
    const times = formats.get(format);
    const key = slot.time + '/' + hall;
    const previous = times.get(key);
    const lowerPrice = slot.price >= 0 && (!(previous?.slot.price >= 0) || slot.price < previous.slot.price);
    if (!previous || lowerPrice) times.set(key, { slot, hall });
  }
  return [...cinemas.values()].sort((a, b) => a.venue.venueName.localeCompare(b.venue.venueName, 'ru'));
}

export default function FilmSchedule({ sessions, initialDate, initialVenue, pushkinOnly, setPushkinOnly, eventPrice }) {
  const headingId = useId();
  const venueFilterId = useId();
  const dateStrip = useRef(null);
  const [pickedDate, setPickedDate] = useState(initialDate ?? '');
  const [pickedVenue, setPickedVenue] = useState(initialVenue ?? '');
  const [pastSelected, setPastSelected] = useState(() => sessions.some((slot) => slot.date === initialDate && slot.past));
  const venues = [...new Map(sessions.map(({ venue_id, venueName }) => [venue_id, venueName]))]
    .sort((a, b) => a[1].localeCompare(b[1], 'ru'));
  const venue = venues.some(([id]) => id === pickedVenue) ? pickedVenue : '';
  const venueSessions = venue ? sessions.filter((slot) => slot.venue_id === venue) : sessions;
  const upcoming = [...new Set(venueSessions.filter((slot) => !slot.past).map((slot) => slot.date))].sort();
  const past = [...new Set(venueSessions.filter((slot) => slot.past).map((slot) => slot.date))].sort().reverse();
  const showingPast = past.length > 0 && (pastSelected || upcoming.length === 0);
  const dates = showingPast ? past : upcoming;
  const date = dates.includes(pickedDate) ? pickedDate : dates[0];
  const cinemas = groupByCinema(venueSessions.filter((slot) => slot.date === date));
  const kinoafishaSchedule = venueSessions.filter((slot) => slot.date === date)
    .map(sessionSource).find((url) => url?.hostname === 'www.kinoafisha.info');
  if (kinoafishaSchedule) kinoafishaSchedule.hash = 'submenu';
  useEffect(() => {
    const strip = dateStrip.current;
    const selected = strip?.querySelector('[aria-pressed="true"]');
    if (!selected) return;
    const { left, right } = selected.getBoundingClientRect();
    const bounds = strip.getBoundingClientRect();
    if (left < bounds.left || right > bounds.right) strip.scrollLeft += (left + right - bounds.left - bounds.right) / 2;
  }, [date]);

  return <section className="film-schedule" id="film-schedule" aria-labelledby={headingId}>
    <div className="film-schedule-header">
      <h2 id={headingId}>Сеансы в Рязани</h2>
      {venues.length > 0 && <div className="film-schedule-filter">
        <label htmlFor={venueFilterId}>Кинотеатр</label>
        <select id={venueFilterId} value={venue} onChange={(event) => setPickedVenue(event.target.value)}>
          <option value="">Все кинотеатры</option>
          {venues.map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select>
      </div>}
    </div>
    {setPushkinOnly && <label className="film-pushkin-filter check">
      <input type="checkbox" checked={pushkinOnly} onChange={(event) => setPushkinOnly(event.target.checked)} />
      Пушкинская карта
    </label>}
    {dates.length > 0 && <div ref={dateStrip} className="film-schedule-dates" role="group" aria-label="Даты сеансов">
      {dates.map((day) => {
        const value = newDate(day);
        return <button type="button" className="film-schedule-date" key={day} aria-pressed={day === date}
          aria-label={fullDate.format(value)} onClick={() => setPickedDate(day)}>
          <span>{weekday.format(value)}</span><time dateTime={day}>{shortDate.format(value)}</time>
        </button>;
      })}
    </div>}
    {upcoming.length > 0 && past.length > 0 && <button type="button" className="film-schedule-archive"
      onClick={() => setPastSelected(!showingPast)}>{showingPast ? 'К ближайшим сеансам' : 'Прошедшие сеансы'}</button>}
    {showingPast && <p className="film-schedule-note">Сеансы на выбранную дату уже прошли.</p>}
    {kinoafishaSchedule && <p className="film-schedule-note">
      <a className="film-schedule-source" href={kinoafishaSchedule.href} target="_blank" rel="noreferrer">Расписание на Киноафише</a>
    </p>}
    {cinemas.length === 0 ? <p className="film-schedule-note" role="status">
      {date ? 'В выбранном кинотеатре на эту дату сеансов нет.' : 'Сеансы пока не опубликованы.'}
    </p> : <div className="film-schedule-venues" aria-label={fullDate.format(newDate(date))}>
      {cinemas.map(({ venue: cinema, formats }) => <article className="film-cinema" key={cinema.venue_id}>
        <div className="film-cinema-place">
          <h3>{cinema.venueName}</h3>
          {cinema.venueDescription && <p>{cinema.venueDescription}</p>}
          <VenueMapLink name={cinema.venueName} address={cinema.venueDescription} />
        </div>
        <div className="film-cinema-formats">
          {[...formats].map(([format, times]) => <div key={format}>
            {format && <h4>{format}</h4>}
            <ul className="film-cinema-times">
              {[...times].sort((a, b) => a[0].localeCompare(b[0], 'ru')).map(([key, { slot, hall }]) => {
                const source = sessionSource(slot);
                const price = eventPrice(slot);
                const time = <time dateTime={slot.date + 'T' + slot.time + ':00+03:00'}>{slot.time}</time>;
                return <li key={key}>
                  {source && source.hostname !== 'www.kinoafisha.info' ? <a href={source.href} target="_blank" rel="noreferrer" className="film-session-time"
                    aria-label={`${slot.pushkinBooking ? 'Сеанс по Пушкинской карте' : 'Расписание у источника'}. ${cinema.venueName}, ${shortDate.format(newDate(slot.date))}, ${slot.time}${hall ? ', ' + hall : ''}, ${price}`}>{time}</a>
                    : <span className="film-session-time">{time}</span>}
                  <span>{price}</span>
                  {slot.pushkinCard && <span className="film-pushkin-label">Пушкинская карта</span>}
                  {hall && <span>{hall}</span>}
                </li>;
              })}
            </ul>
          </div>)}
        </div>
      </article>)}
    </div>}
  </section>;
}
