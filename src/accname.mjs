// An estimate of a control's accessible name and the announcement a screen
// reader is likely to make. This is a documented subset: aria-labelledby,
// aria-label, associated <label>, button text, title and placeholder fallback.
// It is not a replacement for testing with NVDA, JAWS or VoiceOver.

import { findAll, isHidden, textContent, walk } from './parser.mjs';
import { normalizeSpace } from './text.mjs';

export function indexIds(doc) {
  const ids = new Map();
  walk(doc, (node) => {
    if (node.type !== 'element') return;
    const id = node.attrs.id;
    if (id && !ids.has(id)) ids.set(id, node);
  });
  return ids;
}

export function makeContext(doc) {
  const ids = indexIds(doc);
  const parents = new WeakMap();
  walk(doc, (node, parent) => {
    parents.set(node, parent);
  });
  const labelsByFor = new Map();
  for (const label of findAll(doc, 'label')) {
    const target = label.attrs.for;
    if (!target) continue;
    if (!labelsByFor.has(target)) labelsByFor.set(target, []);
    labelsByFor.get(target).push(label);
  }
  return { doc, ids, parents, labelsByFor };
}

const LABELABLE_TAGS = ['input', 'select', 'textarea', 'button'];

function isLabelable(node) {
  if (!node || node.type !== 'element' || !LABELABLE_TAGS.includes(node.tag)) return false;
  if (node.tag !== 'input') return true;
  return (node.attrs.type || 'text').toLowerCase() !== 'hidden';
}

// A wrapping label names only its first labelable descendant. A label that has
// a for attribute is not a wrapping label at all, even when a control happens
// to sit inside it.
function firstLabelableDescendant(label) {
  return findAll(label, LABELABLE_TAGS).filter(isLabelable)[0] || null;
}

function hiddenInTree(node, context) {
  let current = node;
  while (current && current.type === 'element') {
    if (isHidden(current)) return true;
    current = context.parents.get(current);
  }
  return false;
}

export function labelsFor(control, context) {
  if (!isLabelable(control)) return [];
  if (hiddenInTree(control, context)) return [];
  const found = [];
  const id = control.attrs.id;
  // for="x" names only the first element with id="x", and only if that is the
  // control itself. A later duplicate id must not inherit the name.
  if (id && context.ids.get(id) === control) {
    for (const label of context.labelsByFor.get(id) || []) {
      if (!hiddenInTree(label, context) && !found.includes(label)) {
        found.push(label);
      }
    }
  }
  let parent = context.parents.get(control);
  while (parent && parent.type === 'element') {
    if (
      parent.tag === 'label'
      && !('for' in parent.attrs)
      && !hiddenInTree(parent, context)
      && firstLabelableDescendant(parent) === control
      && !found.includes(parent)
    ) {
      found.unshift(parent);
    }
    parent = context.parents.get(parent);
  }
  return found;
}

export function controlRole(control) {
  if (control.tag === 'button') return 'button';
  if (control.tag === 'select') {
    const size = Number(control.attrs.size || 0);
    return control.attrs.multiple || size > 1 ? 'list box' : 'combo box';
  }
  if (control.tag === 'textarea') return 'multiline edit';
  if (control.tag !== 'input') return null;

  const type = (control.attrs.type || 'text').toLowerCase();
  switch (type) {
    case 'hidden':
      return null;
    case 'checkbox':
      return 'checkbox';
    case 'radio':
      return 'radio button';
    case 'range':
      return 'slider';
    case 'number':
      return 'spin button';
    case 'date':
      return 'date field';
    case 'time':
      return 'time field';
    case 'search':
      return 'search box';
    case 'submit':
    case 'reset':
    case 'button':
    case 'image':
    case 'file':
      return 'button';
    default:
      return 'edit';
  }
}

export function accessibleName(control, context) {
  const attrs = control.attrs;
  const missingRefs = [];

  const labelledby = attrs['aria-labelledby'];
  if (labelledby) {
    const parts = [];
    for (const id of labelledby.split(/\s+/).filter(Boolean)) {
      const target = context.ids.get(id);
      if (!target) {
        missingRefs.push(id);
        continue;
      }
      const text = normalizeSpace(textContent(target));
      if (text) parts.push(text);
    }
    const name = normalizeSpace(parts.join(' '));
    if (name) return { name, source: 'aria-labelledby', missingRefs };
  }

  const ariaLabel = normalizeSpace(attrs['aria-label'] || '');
  if (ariaLabel) return { name: ariaLabel, source: 'aria-label', missingRefs };

  const labels = labelsFor(control, context);
  const labelText = normalizeSpace(
    labels.map((label) => textContent(label)).filter(Boolean).join(' '),
  );
  if (labelText) return { name: labelText, source: 'label', missingRefs };

  if (control.tag === 'button') {
    const text = normalizeSpace(textContent(control));
    if (text) return { name: text, source: 'text', missingRefs };
  }

  if (control.tag === 'input') {
    const type = (attrs.type || 'text').toLowerCase();
    if (type === 'submit' || type === 'reset') {
      const value = normalizeSpace(attrs.value || '');
      if (value) return { name: value, source: 'value', missingRefs };
      return { name: type === 'submit' ? 'Submit' : 'Reset', source: 'implicit', missingRefs };
    }
    if (type === 'image') {
      const alt = normalizeSpace(attrs.alt || '');
      if (alt) return { name: alt, source: 'alt', missingRefs };
    }
    if (type === 'button') {
      const value = normalizeSpace(attrs.value || '');
      if (value) return { name: value, source: 'value', missingRefs };
    }
  }

  const title = normalizeSpace(attrs.title || '');
  if (title) return { name: title, source: 'title', missingRefs };

  const placeholder = normalizeSpace(attrs.placeholder || '');
  if (placeholder) return { name: placeholder, source: 'placeholder', missingRefs };

  return { name: '', source: null, missingRefs };
}

export function groupLabel(control, context) {
  let parent = context.parents.get(control);
  while (parent && parent.type === 'element') {
    if (parent.tag === 'fieldset') {
      const legend = parent.children.find(
        (child) => child.type === 'element' && child.tag === 'legend',
      );
      if (legend) return normalizeSpace(textContent(legend));
    }
    parent = context.parents.get(parent);
  }
  return '';
}

export function describeControl(control, info, context, group) {
  const attrs = control.attrs;
  const role = controlRole(control);
  if (!role) return '';
  const parts = info.name ? [info.name, role] : [`Unlabelled ${role}`];
  if ('required' in attrs || attrs['aria-required'] === 'true') parts.push('required');
  if ('readonly' in attrs || attrs['aria-readonly'] === 'true') parts.push('read only');
  if ('disabled' in attrs || attrs['aria-disabled'] === 'true') parts.push('unavailable');
  if (attrs['aria-invalid'] === 'true') parts.push('invalid');
  if (group) parts.push(`group: ${group}`);

  let announcement = `${parts.join(', ')}.`;

  for (const attribute of ['aria-describedby', 'aria-errormessage']) {
    const references = (attrs[attribute] || '').split(/\s+/).filter(Boolean);
    const described = references
      .map((id) => context.ids.get(id))
      .filter(Boolean)
      .map((node) => normalizeSpace(textContent(node)))
      .filter(Boolean)
      .join(' ');
    if (described) announcement += ` Description: ${described}`;
  }

  return announcement;
}

export function controlSummary(control, context) {
  const info = accessibleName(control, context);
  const group = groupLabel(control, context);
  return {
    name: info.name,
    source: info.source,
    missingRefs: info.missingRefs,
    role: controlRole(control),
    group,
    announcement: describeControl(control, info, context, group),
  };
}
