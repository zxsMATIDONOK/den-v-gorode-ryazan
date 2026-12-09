export function createLiveStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS live_events (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL REFERENCES categories(id),
      venue_id TEXT NOT NULL REFERENCES venues(id),
      day_offset INTEGER NOT NULL,
      time TEXT NOT NULL,
      price INTEGER NOT NULL,
      age INTEGER NOT NULL,
      image INTEGER NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      scheduled_date TEXT NOT NULL,
      source_url TEXT NOT NULL,
      price_label TEXT,
      image_url TEXT,
      source_id TEXT NOT NULL
    );
  `);

  const removeSource = db.prepare('DELETE FROM live_events WHERE source_id = ?');
  const insertEvent = db.prepare(`
    INSERT INTO live_events (id, title, category, venue_id, day_offset, time, price, age, image,
      subtitle, description, scheduled_date, source_url, price_label, image_url, source_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const knownPhotos = db.prepare('SELECT DISTINCT source_url, image_url FROM live_events WHERE source_id LIKE ? AND image_url IS NOT NULL');
  const missingPhotos = db.prepare(`SELECT source_url FROM live_events WHERE source_id LIKE ? AND scheduled_date >= ?
    AND image_url IS NULL GROUP BY source_url ORDER BY MIN(scheduled_date), MIN(time), source_url LIMIT 48`);
  const updatePhoto = db.prepare('UPDATE live_events SET image_url = ? WHERE source_id LIKE ? AND source_url = ? AND image_url IS NULL');

  return {
    knownPhotos: (source) => knownPhotos.all(source + ':%'),
    missingPhotos: (source, today) => missingPhotos.all(source + ':%', today),
    updatePhoto: (source, url, photo) => updatePhoto.run(photo, source + ':%', url),
    replaceSource(sourceId, events) {
      db.exec('BEGIN IMMEDIATE');
      try {
        removeSource.run(sourceId);
        for (const event of events) {
          insertEvent.run(event.id, event.title, event.category, event.venue_id, event.day_offset,
            event.time, event.price, event.age, event.image, event.subtitle, event.description,
            event.scheduled_date, event.source_url, event.price_label, event.image_url ?? null, sourceId);
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
