// The state transitions app.js calls for the visible journey. No DOM, so these
// run under plain node:test; the browser still owns rendering and focus.

import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze, fixableFindings } from '../src/findings.mjs';
import { SAMPLE, SAMPLE_NAME } from '../src/sample.mjs';
import {
  MAX_BYTES,
  applySafeFixes,
  changelogText,
  createSession,
  hasFragment,
  loadFragment,
  undoRepairs,
} from '../src/session.mjs';

test('loading the sample sets the baseline and the source name', () => {
  const session = createSession();
  assert.equal(hasFragment(session), false);
  const loaded = loadFragment(session, SAMPLE, SAMPLE_NAME);
  assert.equal(loaded.ok, true);
  assert.equal(session.original, SAMPLE);
  assert.equal(session.current, SAMPLE);
  assert.equal(session.sourceName, SAMPLE_NAME);
  assert.equal(session.changes.length, 0);
  assert.equal(session.baseline.findings.length, 8);
  assert.equal(hasFragment(session), true);
});

test('apply, stop and undo follow the visible journey', () => {
  const session = createSession();
  loadFragment(session, SAMPLE, SAMPLE_NAME);

  const first = applySafeFixes(session);
  assert.equal(first.ok, true);
  assert.equal(first.applied, 1);
  assert.equal(session.changes.length, 1);
  assert.notEqual(session.current, session.original);
  const after = analyze(session.current);
  assert.equal(after.findings.length, 7);
  assert.equal(fixableFindings(after.findings).length, 0);

  const second = applySafeFixes(session);
  assert.equal(second.ok, true);
  assert.equal(second.applied, 0);
  assert.equal(session.changes.length, 1);

  const undone = undoRepairs(session);
  assert.equal(undone.ok, true);
  assert.equal(session.current, session.original);
  assert.equal(session.changes.length, 0);
  assert.equal(analyze(session.current).findings.length, 8);
});

test('an empty fragment is refused without changing the session', () => {
  const session = createSession();
  const loaded = loadFragment(session, '   ', 'empty.html');
  assert.equal(loaded.ok, false);
  assert.equal(loaded.reason, 'empty');
  assert.equal(session.current, '');
  assert.equal(session.baseline, null);
});

test('an oversized fragment is refused without changing the session', () => {
  const session = createSession();
  const loaded = loadFragment(session, 'a'.repeat(MAX_BYTES + 1), 'big.html');
  assert.equal(loaded.ok, false);
  assert.equal(loaded.reason, 'too-large');
  assert.equal(session.current, '');
  assert.equal(session.baseline, null);
});

test('undo with no changes is a no-op, not a crash', () => {
  const session = createSession();
  loadFragment(session, SAMPLE, SAMPLE_NAME);
  const result = undoRepairs(session);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'nothing-to-undo');
  assert.equal(session.current, SAMPLE);
});

test('the downloadable changelog records each applied repair', () => {
  const session = createSession();
  loadFragment(session, SAMPLE, SAMPLE_NAME);
  const generatedAt = new Date('2026-12-17T00:00:00.000Z');

  const before = changelogText(session, generatedAt);
  assert.match(before, /Source: Sample: service appointment form/);
  assert.match(before, /No repairs applied\./);
  assert.match(before, /Generated locally: 2026-12-17T00:00:00\.000Z/);

  applySafeFixes(session);
  const after = changelogText(session, generatedAt);
  assert.match(after, /Associated the visible label "Email address"/);
  assert.match(after, /for="email"/);
  assert.match(after, /Criterion: WCAG 1\.3\.1; 3\.3\.2/);
  assert.match(after, /Line: 5/);
  assert.match(after, /not a compliance certificate/);
});
