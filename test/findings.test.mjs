import test from 'node:test';
import assert from 'node:assert/strict';

import { SEVERITY_RANK, analyze, countBySeverity, fixableFindings } from '../src/findings.mjs';
import { MAX_INPUT_BYTES } from '../src/parser.mjs';
import { SAMPLE, VALID_SAMPLE } from '../src/sample.mjs';

test('the intentionally broken sample yields the documented finding set', () => {
  const analysis = analyze(SAMPLE);
  assert.equal(analysis.ok, true);
  const codes = analysis.findings.map((finding) => finding.code);

  assert.equal(codes.filter((code) => code === 'missing-name').length, 3);
  assert.equal(codes.filter((code) => code === 'placeholder-only').length, 1);
  assert.equal(codes.filter((code) => code === 'duplicate-id').length, 1);
  assert.equal(codes.filter((code) => code === 'ungrouped-group').length, 1);
  assert.equal(codes.filter((code) => code === 'button-no-type').length, 1);
  assert.equal(codes.filter((code) => code === 'unassociated-error').length, 1);
  assert.equal(analysis.findings.length, 8);
});

test('findings are ordered by severity, then document order', () => {
  const analysis = analyze(SAMPLE);
  const ranks = analysis.findings.map((finding) => SEVERITY_RANK[finding.severity]);
  for (let index = 1; index < ranks.length; index += 1) {
    assert.ok(ranks[index] >= ranks[index - 1]);
  }
  const critical = analysis.findings.filter((finding) => finding.severity === 'critical');
  assert.equal(critical.length, 3);
  assert.ok(critical[0].element.line < critical[1].element.line);
  assert.ok(critical[1].element.line < critical[2].element.line);
});

test('a valid fragment has no critical or serious findings', () => {
  const analysis = analyze(VALID_SAMPLE);
  assert.equal(analysis.ok, true);
  const counts = countBySeverity(analysis.findings);
  assert.equal(counts.critical, 0);
  assert.equal(counts.serious, 0);
  assert.equal(analysis.findings.length, 0);
});

test('only the unassociated email label is offered as a safe fix', () => {
  const analysis = analyze(SAMPLE);
  const fixable = fixableFindings(analysis.findings);
  assert.equal(fixable.length, 1);
  assert.equal(fixable[0].fix.control.attrs.id, 'email');
  assert.equal(fixable[0].fix.label.tag, 'label');
  assert.equal(fixable[0].element.line, 6);
});

test('duplicate ids are reported once, at the later element', () => {
  const analysis = analyze(SAMPLE);
  const duplicate = analysis.findings.find((finding) => finding.code === 'duplicate-id');
  assert.ok(duplicate);
  assert.match(duplicate.title, /phone/);
  assert.match(duplicate.detail, /2 elements/);
  assert.equal(duplicate.severity, 'serious');
});

test('a placeholder is not flagged when a real label exists', () => {
  const analysis = analyze('<label for="n">Notes</label><input id="n" placeholder="Optional">');
  assert.equal(analysis.findings.length, 0);
});

test('hidden inputs are not treated as unlabelled controls', () => {
  const analysis = analyze('<input type="hidden" name="token" value="x">');
  assert.equal(analysis.findings.length, 0);
});

test('dangling aria references are reported', () => {
  const analysis = analyze(
    '<label for="a">Name</label><input id="a" aria-describedby="hint missing">',
  );
  const finding = analysis.findings.find((item) => item.code === 'dangling-reference');
  assert.ok(finding);
  assert.match(finding.detail, /"missing"/);
  assert.equal(finding.severity, 'serious');
});

test('a for-reference with no matching id is an orphan label', () => {
  const analysis = analyze('<label for="gone">Name</label>');
  const finding = analysis.findings.find((item) => item.code === 'orphan-label');
  assert.ok(finding);
  assert.match(finding.title, /gone/);
});

test('radios inside a fieldset with a legend are not flagged as ungrouped', () => {
  const analysis = analyze(`
    <fieldset>
      <legend>Contact method</legend>
      <input id="a" type="radio" name="contact" value="email">
      <label for="a">Email</label>
      <input id="b" type="radio" name="contact" value="phone">
      <label for="b">Phone</label>
    </fieldset>`);
  assert.equal(analysis.findings.length, 0);
});

test('oversized input is refused before analysis', () => {
  const analysis = analyze('a'.repeat(MAX_INPUT_BYTES + 1));
  assert.equal(analysis.ok, false);
  assert.equal(analysis.reason, 'too-large');
  assert.equal(analysis.findings.length, 0);
});

test('a labelled select is named and produces no findings', () => {
  const analysis = analyze('<label for="s">Country</label><select id="s"><option>IN</option></select>');
  assert.equal(analysis.ok, true);
  assert.equal(analysis.findings.length, 0);
  assert.equal(analysis.controls[0].name, 'Country');
  assert.equal(analysis.controls[0].role, 'combo box');
});

test('the sample announcement for the unlabelled checkbox is honest', () => {
  const analysis = analyze(SAMPLE);
  const checkbox = analysis.controls.find((control) => control.role === 'checkbox');
  assert.ok(checkbox);
  assert.equal(checkbox.name, '');
  assert.match(checkbox.announcement, /^Unlabelled checkbox\./);
});

test('a later duplicate id does not inherit the first element label', () => {
  const analysis = analyze('<label for="x">Name</label><input id="x"><input id="x">');
  assert.equal(analysis.controls[0].name, 'Name');
  assert.equal(analysis.controls[1].name, '');
  const missing = analysis.findings.filter((finding) => finding.code === 'missing-name');
  assert.equal(missing.length, 1);
  assert.equal(missing[0].element.line, 1);
});

test('a label with for is not also a wrapping label', () => {
  const analysis = analyze('<label for="a">Name <input id="b"></label><input id="a">');
  const byId = new Map(analysis.controls.map((control) => [control.node.attrs.id, control]));
  assert.equal(byId.get('a').name, 'Name');
  assert.equal(byId.get('b').name, '');
  assert.equal(analysis.findings.filter((finding) => finding.code === 'missing-name').length, 1);
});

test('a wrapping label names only its first labelable descendant', () => {
  const analysis = analyze('<label>Name <input id="a"><input id="b"></label>');
  const byId = new Map(analysis.controls.map((control) => [control.node.attrs.id, control]));
  assert.equal(byId.get('a').name, 'Name');
  assert.equal(byId.get('b').name, '');
});

test('controls hidden by themselves or an ancestor are not analyzed', () => {
  for (const source of [
    '<input type="text" name="self" hidden>',
    '<div hidden><label>Email</label><input type="email" name="email"></div>',
    '<div aria-hidden="true"><input type="text" name="aria"></div>',
  ]) {
    const analysis = analyze(source);
    assert.equal(analysis.controls.length, 0, source);
    assert.equal(analysis.findings.length, 0, source);
  }
});

test('an adjacent alert is reported when the control does not reference it', () => {
  const source = '<label for="c">I agree</label><input id="c" type="checkbox"><p id="e" role="alert">Required</p>';
  const analysis = analyze(source);
  const finding = analysis.findings.find((item) => item.code === 'unassociated-error');
  assert.ok(finding);
  assert.match(finding.detail, /Required/);
  assert.equal(finding.fix, null);
});

test('an adjacent alert that is referenced is not reported', () => {
  const source = '<label for="c">I agree</label><input id="c" type="checkbox" aria-describedby="e"><p id="e" role="alert">Required</p>';
  const analysis = analyze(source);
  assert.equal(analysis.findings.length, 0);
});

test('a label pointing at a non-labelable element is an orphan', () => {
  const analysis = analyze('<label for="box">Name</label><div id="box"></div>');
  const finding = analysis.findings.find((item) => item.code === 'orphan-label');
  assert.ok(finding);
  assert.match(finding.title, /cannot be labelled/);
});

test('a label with no control is an orphan', () => {
  const analysis = analyze('<label>Email</label><p>x</p>');
  const finding = analysis.findings.find((item) => item.code === 'orphan-label');
  assert.ok(finding);
  assert.match(finding.title, /names no control/);
});

test('a label immediately before a control is a repair candidate, not an orphan', () => {
  const analysis = analyze('<label>Email</label><input type="email" name="email">');
  assert.equal(analysis.findings.filter((item) => item.code === 'orphan-label').length, 0);
  assert.equal(analysis.findings.filter((item) => item.code === 'missing-name').length, 1);
  assert.ok(analysis.findings[0].fix);
});

test('line numbers stay correct across a large fragment', () => {
  const count = 1500;
  const body = Array.from({ length: count }, (_, index) => `<input id="f${index}" type="text">`).join('\n');
  const analysis = analyze(`<form>\n${body}\n</form>`);
  assert.equal(analysis.ok, true);
  assert.equal(analysis.controls.length, count);
  assert.equal(analysis.controls[count - 1].line, count + 1);
  assert.equal(analysis.findings.length, count);
  assert.equal(analysis.findings[analysis.findings.length - 1].element.line, count + 1);
});
