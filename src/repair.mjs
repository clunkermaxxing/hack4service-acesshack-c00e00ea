// Minimal, reversible repairs. Only associations that are unambiguous are
// applied: an existing visible <label> immediately before a control, with no
// for attribute, on a control that currently has no accessible name.
// Everything else is left for a person.

import { analyze } from './findings.mjs';
import { lineOf } from './parser.mjs';
import { escapeAttribute, normalizeSpace } from './text.mjs';

function insertionFor(source, node, text) {
  if (!node || !Number.isInteger(node.openEnd)) return null;
  const end = node.openEnd;
  if (source[end - 1] !== '>') return null;
  const selfClosing = source[end - 2] === '/';
  return { pos: selfClosing ? end - 2 : end - 1, text };
}

export function repair(source) {
  const analysis = analyze(source);
  if (!analysis.ok) {
    return {
      ok: false,
      reason: analysis.reason,
      source,
      changes: [],
      applied: 0,
    };
  }

  const insertions = [];
  const changes = [];
  const usedIds = new Set(analysis.ids.keys());
  let counter = 0;

  for (const finding of analysis.findings) {
    if (!finding.fix || finding.fix.kind !== 'associate-label') continue;
    const { label, control, labelText } = finding.fix;
    let id = control.attrs.id;
    const generated = !id;
    const pending = [];

    if (generated) {
      do {
        counter += 1;
        id = `announce-field-${counter}`;
      } while (usedIds.has(id));
      const controlInsertion = insertionFor(source, control, ` id="${escapeAttribute(id)}"`);
      if (!controlInsertion) continue;
      pending.push(controlInsertion);
    }

    // Both halves of an association must be insertable before either is kept.
    // Otherwise a generated id could ship without a label pointing at it.
    const labelInsertion = insertionFor(source, label, ` for="${escapeAttribute(id)}"`);
    if (!labelInsertion) continue;
    pending.push(labelInsertion);

    if (generated) usedIds.add(id);
    insertions.push(...pending);

    changes.push({
      kind: 'associate-label',
      summary: `Associated the visible label "${normalizeSpace(labelText)}" with <${control.tag}>.`,
      detail: generated
        ? `Added id="${id}" to the control and for="${id}" to the label.`
        : `Added for="${id}" to the label; the control already had that id.`,
      criterion: 'WCAG 1.3.1; 3.3.2',
      line: lineOf(source, label.start),
      target: `<${control.tag}${control.attrs.id ? ` id="${control.attrs.id}"` : ''}>`,
      targetId: id,
    });
  }

  if (changes.length === 0) {
    return { ok: true, source, changes: [], applied: 0 };
  }

  insertions.sort((left, right) => right.pos - left.pos);
  let output = source;
  for (const insertion of insertions) {
    output = output.slice(0, insertion.pos) + insertion.text + output.slice(insertion.pos);
  }

  const check = analyze(output);
  if (!check.ok) {
    return {
      ok: false,
      reason: 'repair-produced-invalid-fragment',
      source,
      changes: [],
      applied: 0,
    };
  }

  // A parse is not proof of an association. Verify each target control now has
  // a label-derived name and no remaining missing-name finding. If any repair
  // failed that test, refuse the whole batch rather than announce a fix.
  for (const change of changes) {
    const target = check.controls.find((control) => control.node.attrs.id === change.targetId);
    const stillMissing = target && check.findings.some(
      (finding) => finding.code === 'missing-name' && finding.element.line === target.line,
    );
    if (!target || !target.name || target.source !== 'label' || stillMissing) {
      return {
        ok: false,
        reason: 'repair-did-not-resolve',
        source,
        changes: [],
        applied: 0,
      };
    }
  }

  return { ok: true, source: output, changes, applied: changes.length };
}
