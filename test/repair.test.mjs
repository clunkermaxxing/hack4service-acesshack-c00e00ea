import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze } from '../src/findings.mjs';
import { repair } from '../src/repair.mjs';
import { SAMPLE } from '../src/sample.mjs';
import { escapeHtml } from '../src/text.mjs';

test('repairs the one unambiguous label association in the sample', () => {
  const result = repair(SAMPLE);
  assert.equal(result.ok, true);
  assert.equal(result.applied, 1);
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].kind, 'associate-label');
  assert.match(result.source, /<label for="email">Email address<\/label>/);
  assert.equal(result.source.match(/for="email"/g).length, 1);
});

test('after the repair the email control has a real name and one finding fewer', () => {
  const before = analyze(SAMPLE);
  const repaired = repair(SAMPLE);
  const after = analyze(repaired.source);
  assert.equal(before.findings.length, 8);
  assert.equal(after.findings.length, before.findings.length - 1);
  const email = after.controls.find((control) => control.node.attrs.id === 'email');
  assert.equal(email.name, 'Email address');
  assert.match(email.announcement, /^Email address, edit, required\./);
});

test('repair preserves unrelated bytes and does not apply risky fixes', () => {
  const result = repair(SAMPLE);
  assert.ok(result.source.includes('<h1>Book a service appointment</h1>'));
  assert.ok(result.source.includes('placeholder="Anything we should know?"'));
  assert.ok(result.source.includes('id="consent-error"'));
  assert.ok(result.source.includes('<button>Request appointment</button>'));
  const after = analyze(result.source);
  assert.ok(after.findings.some((finding) => finding.code === 'placeholder-only'));
  assert.ok(after.findings.some((finding) => finding.code === 'duplicate-id'));
});

test('repair is idempotent', () => {
  const once = repair(SAMPLE);
  const twice = repair(once.source);
  assert.equal(twice.applied, 0);
  assert.equal(twice.source, once.source);
});

test('a control without an id gets a generated, unique id', () => {
  const source = '<label>Email</label><input type="email" name="email">';
  const result = repair(source);
  assert.equal(result.ok, true);
  assert.equal(result.applied, 1);
  assert.match(result.source, /<label for="announce-field-1">Email<\/label>/);
  assert.match(result.source, /id="announce-field-1"/);
  const after = analyze(result.source);
  assert.equal(after.controls[0].name, 'Email');
});

test('an unassociated label after a control is not auto-connected', () => {
  const source = '<input type="text" name="q"><label>Query</label>';
  const result = repair(source);
  assert.equal(result.ok, true);
  assert.equal(result.applied, 0);
  assert.equal(result.source, source);
});

test('a bare control with no visible label is not given invented text', () => {
  const result = repair('<input type="text" name="q">');
  assert.equal(result.ok, true);
  assert.equal(result.applied, 0);
  assert.equal(result.source, '<input type="text" name="q">');
});

test('repair refuses input over the cap and leaves it untouched', () => {
  const source = 'a'.repeat(200 * 1024 + 1);
  const result = repair(source);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'too-large');
  assert.equal(result.source, source);
});

test('source escaping neutralizes markup and attribute payloads', () => {
  assert.equal(
    escapeHtml('<img src=x onerror="alert(1)">'),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
  );
  const analysis = analyze('<script>alert(1)</script><label for="a">Name</label><input id="a">');
  assert.equal(analysis.ok, true);
  assert.ok(analysis.notes.some((note) => note.code === 'stripped'));
});

test('a hidden label is never used as an automatic repair', () => {
  const source = '<label hidden>Email</label><input type="email" name="email">';
  const analysis = analyze(source);
  assert.equal(analysis.findings.length, 1);
  assert.equal(analysis.findings[0].code, 'missing-name');
  assert.equal(analysis.findings[0].fix, null);
  const result = repair(source);
  assert.equal(result.applied, 0);
  assert.equal(result.source, source);
});

test('a label that already wraps another control is not re-associated', () => {
  const source = '<label>Email <input id="wrapped" type="email"></label><input id="other" type="email">';
  const analysis = analyze(source);
  const missing = analysis.findings.filter((finding) => finding.code === 'missing-name');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].fix, null);
  const result = repair(source);
  assert.equal(result.applied, 0);
  assert.equal(result.source, source);
});

test('an id that resolves to a different element blocks the repair', () => {
  const source = '<span id="dup">Token</span><label>Email</label><input id="dup" type="email">';
  const analysis = analyze(source);
  const missing = analysis.findings.find((finding) => finding.code === 'missing-name');
  assert.ok(missing);
  assert.equal(missing.fix, null);
  assert.ok(analysis.findings.some((finding) => finding.code === 'duplicate-id'));
  const result = repair(source);
  assert.equal(result.applied, 0);
  assert.equal(result.source, source);
});

test('an empty for attribute is already a for attribute and blocks the repair', () => {
  const source = '<label for="">Email</label><input type="email" name="email">';
  const analysis = analyze(source);
  const missing = analysis.findings.find((finding) => finding.code === 'missing-name');
  assert.ok(missing);
  assert.equal(missing.fix, null);
  assert.ok(analysis.findings.some((finding) => finding.code === 'orphan-label'));

  const result = repair(source);
  assert.equal(result.ok, true);
  assert.equal(result.applied, 0);
  assert.equal(result.source, source);
});

test('a whitespace for attribute and a bare for attribute also block the repair', () => {
  for (const source of [
    '<label for=" ">Email</label><input type="email" name="email">',
    '<label for>Email</label><input type="email" name="email">',
  ]) {
    const result = repair(source);
    assert.equal(result.ok, true, source);
    assert.equal(result.applied, 0, source);
    assert.equal(result.source, source, source);
  }
});

test('repeating Apply never stacks a second for attribute', () => {
  const once = repair(SAMPLE);
  const twice = repair(once.source);
  const thrice = repair(twice.source);
  assert.equal(twice.applied, 0);
  assert.equal(thrice.applied, 0);
  assert.equal(thrice.source, once.source);
  assert.equal((once.source.match(/for="email"/g) || []).length, 1);
});
