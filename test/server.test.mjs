// The static server is exercised on an ephemeral loopback port. These tests do
// not touch the network beyond 127.0.0.1, do not bind 4173 and do not write.

import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';

import { createStaticServer } from '../server.mjs';

async function withServer(run) {
  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const { port } = server.address();
    await run(port);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function rawRequest(port, path, method = 'GET') {
  return new Promise((resolve, reject) => {
    const call = request({ host: '127.0.0.1', port, path, method }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });
    call.on('error', reject);
    call.end();
  });
}

test('GET / serves the app with the offline CSP', async () => {
  await withServer(async (port) => {
    const response = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(response.headers.get('content-security-policy'), /connect-src 'none'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const body = await response.text();
    assert.match(body, /Live services: none\./);
    assert.match(body, /No credentials are configured/);
  });
});

test('HEAD returns headers without a body', async () => {
  await withServer(async (port) => {
    const response = await fetch(`http://127.0.0.1:${port}/`, { method: 'HEAD' });
    assert.equal(response.status, 200);
    assert.ok(Number(response.headers.get('content-length')) > 0);
    assert.equal(await response.text(), '');
  });
});

test('methods other than GET and HEAD are refused', async () => {
  await withServer(async (port) => {
    const response = await rawRequest(port, '/', 'POST');
    assert.equal(response.status, 405);
    assert.equal(response.headers.allow, 'GET, HEAD');
    assert.match(response.body, /Method not allowed/);
  });
});

test('encoded traversal is refused before the filesystem is touched', async () => {
  await withServer(async (port) => {
    const response = await rawRequest(port, '/..%2f..%2fetc%2fpasswd');
    assert.equal(response.status, 403);
    assert.match(response.body, /Forbidden/);
  });
});

test('a missing file is 404 and a dotfile is not served', async () => {
  await withServer(async (port) => {
    const missing = await rawRequest(port, '/no-such-file.txt');
    assert.equal(missing.status, 404);
    const dotfile = await rawRequest(port, '/.git/config');
    assert.equal(dotfile.status, 404);
  });
});

test('a module is served as JavaScript', async () => {
  await withServer(async (port) => {
    const response = await rawRequest(port, '/src/session.mjs');
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /text\/javascript/);
    assert.match(response.body, /applySafeFixes/);
  });
});
