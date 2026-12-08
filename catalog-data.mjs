import * as city from './catalog-city.mjs';
import * as music from './catalog-music.mjs';
import * as theatre from './catalog-theatre.mjs';

export const categories = [
  ['music', 'Концерты'],
  ['theatre', 'Театр'],
  ['art', 'Выставки'],
  ['film', 'Кино'],
  ['workshop', 'Мастер-классы'],
  ['city', 'Фестивали'],
  ['family', 'Детям'],
  ['show', 'Шоу'],
];

export const venues = [...theatre.venues, ...music.venues, ...city.venues];
export const events = [...theatre.events, ...music.events, ...city.events];
