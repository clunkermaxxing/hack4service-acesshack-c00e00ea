// The browser journey without the DOM: load, analyze, apply safe repairs,
// re-analyze, stop when nothing is safe, and undo to the original string.
// app.js owns rendering and focus; this module owns the state transitions so
// they can be exercised by node:test without a browser dependency.

import { analyze } from './findings.mjs';
import { repair } from './repair.mjs';

export const MAX_BYTES = 200 * 1024;

export function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

export function createSession() {
  return {
    original: '',
    current: '',
    baseline: null,
    changes: [],
    sourceName: '',
  };
}

export function loadFragment(session, text, name = '') {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, reason: 'empty', analysis: null };
  }
  if (byteLength(text) > MAX_BYTES) {
    return { ok: false, reason: 'too-large', analysis: null };
  }
  session.original = text;
  session.current = text;
  session.changes = [];
  session.sourceName = name;
  session.baseline = analyze(text);
  return { ok: true, reason: null, analysis: session.baseline };
}

export function hasFragment(session) {
  return Boolean(session.current);
}

export function applySafeFixes(session) {
  const result = repair(session.current);
  if (!result.ok) {
    return { ok: false, reason: result.reason, applied: 0 };
  }
  if (result.applied === 0) {
    return { ok: true, reason: null, applied: 0 };
  }
  session.current = result.source;
  session.changes.push(...result.changes);
  return { ok: true, reason: null, applied: result.applied };
}

export function undoRepairs(session) {
  if (session.changes.length === 0) {
    return { ok: false, reason: 'nothing-to-undo' };
  }
  session.current = session.original;
  session.changes = [];
  return { ok: true, reason: null };
}

export function changelogText(session, generatedAt = new Date()) {
  const lines = [
    'Announce repair changelog',
    `Source: ${session.sourceName || 'pasted fragment'}`,
    `Generated locally: ${generatedAt.toISOString()}`,
    'No external request was made. Review every change before shipping.',
    '',
  ];
  if (session.changes.length === 0) {
    lines.push('No repairs applied.');
  } else {
    session.changes.forEach((change, index) => {
      lines.push(`${index + 1}. ${change.summary}`);
      lines.push(`   ${change.detail}`);
      lines.push(`   Criterion: ${change.criterion}`);
      lines.push(`   Line: ${change.line}`);
      lines.push('');
    });
  }
  lines.push('Scope: fragment-level checks only. This is not a compliance certificate.');
  return lines.join('\n');
}
