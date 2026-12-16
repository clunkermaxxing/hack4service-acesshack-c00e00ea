import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

const MODULES = [
  'app.js',
  'boot.js',
  'server.mjs',
  'src/parser.mjs',
  'src/accname.mjs',
  'src/findings.mjs',
  'src/repair.mjs',
  'src/sample.mjs',
  'src/session.mjs',
  'src/text.mjs',
];

test('shipped code contains no client network calls', () => {
  const banned = [/fetch\s*\(/, /XMLHttpRequest/, /WebSocket\s*\(/, /sendBeacon\s*\(/, /EventSource\s*\(/];
  for (const file of MODULES) {
    const source = read(file);
    for (const pattern of banned) {
      assert.doesNotMatch(source, pattern, `${file} must not initiate network traffic`);
    }
  }
});

test('the page is a module app with a skip link and an honest offline status', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /type="module" src="\.\/app\.js"/);
  assert.match(html, /class="skip-link"/);
  assert.match(html, /Live services: none\./);
  assert.match(html, /No credentials are configured/);
});

test('every panel tab names an existing pane', () => {
  const html = read('index.html');
  const targets = [...html.matchAll(/aria-controls="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(targets, ['pane-source', 'pane-issues', 'pane-preview']);
  for (const id of targets) {
    assert.ok(html.includes(`id="${id}"`), `${id} must exist in the workbench`);
  }
});

test('the server binds all interfaces and honours PORT', () => {
  const server = read('server.mjs');
  assert.match(server, /const host = '0\.0\.0\.0'/);
  assert.match(server, /process\.env\.PORT/);
  assert.match(server, /server\.listen\(port, host/);
  assert.match(server, /export function createStaticServer/);
});

test('the app does not persist user fragments', () => {
  const app = read('app.js');
  assert.doesNotMatch(app, /localStorage|sessionStorage|indexedDB/);
  assert.doesNotMatch(app, /DATA_DIR/);
});
