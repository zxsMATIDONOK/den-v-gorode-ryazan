import React from 'react';
import { MapPin } from 'lucide-react';

export default function VenueMapLink({ name, address }) {
  const url = new URL('https://yandex.ru/maps/');
  url.searchParams.set('text', [name, address].filter(Boolean).join(', '));

  return <a className="venue-map-link" href={url.href} target="_blank" rel="noreferrer"
    aria-label={`Показать на карте ${name}`}>
    <MapPin size={16} aria-hidden="true" /> На карте
  </a>;
}
