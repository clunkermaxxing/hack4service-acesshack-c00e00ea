import test from 'node:test';
import assert from 'node:assert/strict';

import { findAll, parse } from '../src/parser.mjs';
import { accessibleName, controlSummary, makeContext } from '../src/accname.mjs';

function nameFor(html, tag = 'input') {
  const { doc } = parse(html);
  const context = makeContext(doc);
  const [control] = findAll(doc, tag);
  return accessibleName(control, context);
}

test('aria-labelledby wins over aria-label and label', () => {
  const result = nameFor(
    '<span id="n">Full name</span><label for="f">Other</label><input id="f" aria-labelledby="n" aria-label="Third">',
  );
  assert.equal(result.name, 'Full name');
  assert.equal(result.source, 'aria-labelledby');
});

test('aria-labelledby skips hidden targets and reports missing ids', () => {
  const result = nameFor(
    '<span id="n" hidden>Hidden</span><span id="m">Visible</span><input aria-labelledby="n m gone">',
  );
  assert.equal(result.name, 'Visible');
  assert.deepEqual(result.missingRefs, ['gone']);
});

test('aria-label wins when labelledby is absent', () => {
  const result = nameFor('<label for="f">Other</label><input id="f" aria-label="Third">');
  assert.equal(result.name, 'Third');
  assert.equal(result.source, 'aria-label');
});

test('a for-associated label names the control', () => {
  const result = nameFor('<label for="f">  Email   address </label><input id="f">');
  assert.equal(result.name, 'Email address');
  assert.equal(result.source, 'label');
});

test('a wrapping label names the control', () => {
  const result = nameFor('<label>Email <input id="e"></label>');
  assert.equal(result.name, 'Email');
  assert.equal(result.source, 'label');
});

test('placeholder is a last-resort name and is marked', () => {
  const result = nameFor('<input placeholder="Full name">');
  assert.equal(result.name, 'Full name');
  assert.equal(result.source, 'placeholder');
});

test('title is used before placeholder', () => {
  const result = nameFor('<input title="Search" placeholder="Type here">');
  assert.equal(result.name, 'Search');
  assert.equal(result.source, 'title');
});

test('button name comes from its text', () => {
  const result = nameFor('<button><span>Save</span> draft</button>', 'button');
  assert.equal(result.name, 'Save draft');
  assert.equal(result.source, 'text');
});

test('submit inputs have an implicit name', () => {
  const result = nameFor('<input type="submit">');
  assert.equal(result.name, 'Submit');
  assert.equal(result.source, 'implicit');
});

test('an unlabelled control has no invented name', () => {
  const result = nameFor('<input id="x" type="text">');
  assert.equal(result.name, '');
  assert.equal(result.source, null);
});

test('textarea picks up its for-associated label', () => {
  const result = nameFor('<label for="t">Notes</label><textarea id="t"></textarea>', 'textarea');
  assert.equal(result.name, 'Notes');
  assert.equal(result.source, 'label');
});

test('aria-labelledby joins multiple references in order', () => {
  const result = nameFor(
    '<span id="a">Full</span> <span id="b">name</span><input aria-labelledby="a b">',
  );
  assert.equal(result.name, 'Full name');
  assert.equal(result.source, 'aria-labelledby');
});

test('button text skips hidden descendants', () => {
  const result = nameFor('<button><span hidden>Icon</span>Save</button>', 'button');
  assert.equal(result.name, 'Save');
  assert.equal(result.source, 'text');
});

test('a duplicate id later in the document does not inherit the label', () => {
  const { doc } = parse('<label for="f">Email</label><input id="f"><input id="f">');
  const context = makeContext(doc);
  const inputs = findAll(doc, 'input');
  assert.equal(accessibleName(inputs[0], context).name, 'Email');
  assert.equal(accessibleName(inputs[1], context).name, '');
});

test('a label with for is not a wrapping label for a different control', () => {
  const { doc } = parse('<label for="a">Name <input id="b"></label><input id="a">');
  const context = makeContext(doc);
  const byId = new Map(findAll(doc, 'input').map((input) => [input.attrs.id, input]));
  assert.equal(accessibleName(byId.get('a'), context).name, 'Name');
  assert.equal(accessibleName(byId.get('b'), context).name, '');
});

test('a wrapping label names only its first labelable descendant', () => {
  const { doc } = parse('<label>Name <input id="a"><input id="b"></label>');
  const context = makeContext(doc);
  const byId = new Map(findAll(doc, 'input').map((input) => [input.attrs.id, input]));
  assert.equal(accessibleName(byId.get('a'), context).name, 'Name');
  assert.equal(accessibleName(byId.get('b'), context).name, '');
});

test('a label hidden by an ancestor does not name a visible control', () => {
  const { doc } = parse('<div hidden><label for="f">Email</label></div><input id="f">');
  const context = makeContext(doc);
  const [input] = findAll(doc, 'input');
  assert.equal(accessibleName(input, context).name, '');
});

test('announcement includes role, required state and description', () => {
  const { doc } = parse(
    '<label for="e">Email</label><input id="e" type="email" required aria-describedby="hint"><p id="hint">We reply within a day.</p>',
  );
  const context = makeContext(doc);
  const [input] = findAll(doc, 'input');
  const summary = controlSummary(input, context);
  assert.match(summary.announcement, /^Email, edit, required\./);
  assert.match(summary.announcement, /Description: We reply within a day\./);
});
