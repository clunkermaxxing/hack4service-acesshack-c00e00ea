// The end-to-end journey the UI exposes: load the broken sample, apply the one
// safe repair, re-check, stop when no safe repair is left, and undo. The browser
// owns the DOM; these tests own the analysis and repair facts behind it.

import test from 'node:test';
import assert from 'node:assert/strict';

import { analyze, countBySeverity, fixableFindings } from '../src/findings.mjs';
import { repair } from '../src/repair.mjs';
import { SAMPLE } from '../src/sample.mjs';

test('the sample journey: eight findings, one repair, seven findings, then stop', () => {
  const before = analyze(SAMPLE);
  assert.equal(before.findings.length, 8);
  assert.equal(fixableFindings(before.findings).length, 1);

  const first = repair(SAMPLE);
  assert.equal(first.applied, 1);
  const after = analyze(first.source);
  assert.equal(after.findings.length, 7);
  assert.equal(fixableFindings(after.findings).length, 0);
  assert.equal(countBySeverity(after.findings).critical, 2);

  const second = repair(first.source);
  assert.equal(second.applied, 0);
  assert.equal(second.source, first.source);
});

test('the changelog records the association, the source and its criterion', () => {
  const result = repair(SAMPLE);
  assert.equal(result.changes.length, 1);
  const [change] = result.changes;
  assert.match(change.summary, /Email address/);
  assert.match(change.detail, /for="email"/);
  assert.match(change.criterion, /WCAG 1\.3\.1/);
  assert.equal(change.line, 5);
});

test('undo restores the original analysis, not a cached count', () => {
  const repaired = repair(SAMPLE).source;
  assert.notEqual(repaired, SAMPLE);
  const undone = analyze(SAMPLE);
  assert.equal(undone.findings.length, 8);
  const email = undone.controls.find((control) => control.node.attrs.id === 'email');
  assert.equal(email.name, '');
  assert.match(email.announcement, /^Unlabelled edit, required\./);
});

test('the repaired sample leaves the human-decision findings in place', () => {
  const analysis = analyze(repair(SAMPLE).source);
  const codes = analysis.findings.map((finding) => finding.code);
  assert.equal(codes.length, 7);
  for (const code of ['missing-name', 'placeholder-only', 'duplicate-id', 'ungrouped-group', 'unassociated-error', 'button-no-type']) {
    assert.ok(codes.includes(code), `${code} should remain after the safe repair`);
  }
});

test('a fragment with no controls is a valid empty state', () => {
  const analysis = analyze('<p>No form here.</p>');
  assert.equal(analysis.ok, true);
  assert.equal(analysis.controls.length, 0);
  assert.equal(analysis.findings.length, 0);
  assert.equal(countBySeverity(analysis.findings).critical, 0);
});
