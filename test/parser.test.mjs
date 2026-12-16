import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_INPUT_BYTES,
  buildLineIndex,
  findAll,
  lineAtIndex,
  lineOf,
  parse,
  textContent,
} from '../src/parser.mjs';

test('parses quoted, unquoted and boolean attributes', () => {
  const result = parse('<input id=a title="Tom &amp; Jerry" disabled>');
  assert.equal(result.ok, true);
  const [input] = findAll(result.doc, 'input');
  assert.equal(input.attrs.id, 'a');
  assert.equal(input.attrs.title, 'Tom & Jerry');
  assert.equal(input.attrs.disabled, '');
  assert.equal(input.selfClosing, false);
});

test('decodes named and numeric entities in text', () => {
  const { doc } = parse('<p>A&nbsp;B &lt; C &#38; D &#x41;</p>');
  const [paragraph] = findAll(doc, 'p');
  assert.equal(textContent(paragraph), 'A\u00a0B < C & D A');
});

test('ignores comments and doctypes', () => {
  const result = parse('<!doctype html><!-- <input id="ghost"> --><p>x</p>');
  assert.equal(findAll(result.doc, 'input').length, 0);
  assert.equal(textContent(findAll(result.doc, 'p')[0]), 'x');
});

test('keeps void elements as siblings, not parents', () => {
  const { doc } = parse('<div><br><span>x</span></div>');
  const [div] = findAll(doc, 'div');
  const elementChildren = div.children.filter((child) => child.type === 'element');
  assert.equal(elementChildren.length, 2);
  const br = elementChildren.find((child) => child.tag === 'br');
  assert.equal(br.end, br.openEnd);
  assert.equal(textContent(div), 'x');
});

test('recovers unclosed elements and still exposes their text', () => {
  const result = parse('<label for="x">Name<input id="x">');
  const [label] = findAll(result.doc, 'label');
  assert.equal(textContent(label).trim(), 'Name');
  assert.equal(findAll(result.doc, 'input').length, 1);
  assert.ok(result.notes.some((note) => note.code === 'unclosed'));
});

test('never parses markup inside script content', () => {
  const result = parse('<script>if (a < b) document.write("<input>")</script><p>ok</p>');
  assert.equal(findAll(result.doc, 'input').length, 0);
  const [script] = findAll(result.doc, 'script');
  assert.equal(script.children.length, 0);
  assert.equal(textContent(findAll(result.doc, 'p')[0]), 'ok');
  assert.ok(result.notes.some((note) => note.code === 'stripped'));
});

test('treats textarea content as text, not markup', () => {
  const { doc } = parse('<textarea id="t"><b>x</b></textarea>');
  assert.equal(findAll(doc, 'b').length, 0);
  assert.equal(textContent(findAll(doc, 'textarea')[0]), '<b>x</b>');
});

test('uses the first duplicate attribute, like an HTML parser', () => {
  const { doc } = parse('<input id="a" id="b">');
  const [input] = findAll(doc, 'input');
  assert.equal(input.attrs.id, 'a');
  assert.equal(input.attrList.length, 2);
});

test('refuses fragments over the byte cap', () => {
  const result = parse('a'.repeat(MAX_INPUT_BYTES + 1));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'too-large');
  assert.equal(result.doc, null);
});

test('notes stray closing tags instead of throwing', () => {
  const result = parse('<p>a</p></div>');
  assert.ok(result.notes.some((note) => note.code === 'stray-close'));
  assert.equal(textContent(findAll(result.doc, 'p')[0]), 'a');
});

test('notes a stray closing tag after a recovered subtree', () => {
  const result = parse('<div><label for="x">Name</label><input id="x"></div></label>');
  assert.equal(findAll(result.doc, 'input').length, 1);
  const [div] = findAll(result.doc, 'div');
  assert.equal(textContent(div), 'Name');
  assert.ok(result.notes.some((note) => note.code === 'stray-close'));
});

test('accepts self-closing input syntax', () => {
  const result = parse('<input id="x" />');
  assert.equal(result.ok, true);
  const [input] = findAll(result.doc, 'input');
  assert.equal(input.attrs.id, 'x');
  assert.equal(input.selfClosing, true);
});

test('the precomputed line index matches lineOf at every offset', () => {
  const source = 'one\ntwo\n\nfour\nfive';
  const starts = buildLineIndex(source);
  for (let index = 0; index <= source.length; index += 1) {
    assert.equal(lineAtIndex(index, starts), lineOf(source, index), `offset ${index}`);
  }
});
