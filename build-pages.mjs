import assert from 'node:assert/strict';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const server = await createServer({
  mode: 'snapshot',
  server: { host: '127.0.0.1', port: 0, watch: null },
});
let catalog;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  const response = await fetch('http://127.0.0.1:' + port + '/api/catalog');
  if (!response.ok) throw new Error('Cannot export the catalog: HTTP ' + response.status);
  catalog = await response.json();
} finally {
  await server.close();
}

const infinity = process.argv.includes('--infinity');
const output = infinity ? 'dist' : 'docs';
assert.ok(catalog.events.length > 0, 'Catalog must contain events');
const routes = ['catalog', 'calendar', 'venues', 'saved', '403'];
for (const { id } of catalog.events) {
  assert.match(id, /^[a-z0-9-]+$/);
  routes.push('event/' + id);
}
for (const route of routes) {
  await mkdir(join(output, route), { recursive: true });
  await copyFile(join(output, 'index.html'), join(output, route, 'index.html'));
}
await copyFile(join(output, 'index.html'), join(output, '404.html'));
await writeFile(join(output, 'catalog.json'), JSON.stringify(catalog) + '\n');
if (infinity) await writeFile(join(output, '.htaccess'), 'ErrorDocument 404 /404.html\n');
else await writeFile(join(output, '.nojekyll'), '');

