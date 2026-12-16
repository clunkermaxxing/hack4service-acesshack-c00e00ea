// Deterministic findings for a form fragment. No network, no model, no scores.
// Severity is a repair priority, not a legal compliance rating.

import {
  buildLineIndex,
  findAll,
  isHidden,
  lineAtIndex,
  parse,
  textContent,
  walk,
} from './parser.mjs';
import {
  accessibleName,
  controlRole,
  describeControl,
  groupLabel,
  makeContext,
} from './accname.mjs';
import { normalizeSpace } from './text.mjs';

export const SEVERITY_RANK = { critical: 0, serious: 1, moderate: 2 };

const CONTROLS = new Set(['input', 'select', 'textarea', 'button']);
const LABELABLE_TAGS = ['input', 'select', 'textarea', 'button'];

function isControl(node) {
  return node.type === 'element' && CONTROLS.has(node.tag);
}

function isLabelable(node) {
  if (!node || node.type !== 'element' || !LABELABLE_TAGS.includes(node.tag)) return false;
  if (node.tag !== 'input') return true;
  return (node.attrs.type || 'text').toLowerCase() !== 'hidden';
}

// hidden="", aria-hidden="true" or display:none on any ancestor removes the
// subtree from the accessibility tree. Analysing a hidden control would invent
// a finding for something a screen reader never reaches, and a repair there
// would be busywork.
function hiddenInTree(node, context) {
  let current = node;
  while (current && current.type === 'element') {
    if (isHidden(current)) return true;
    current = context.parents.get(current);
  }
  return false;
}

function previousElementSibling(parent, node) {
  if (!parent || !parent.children) return null;
  const index = parent.children.indexOf(node);
  if (index < 0) return null;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (parent.children[i].type === 'element') return parent.children[i];
  }
  return null;
}

function nextElementSibling(parent, node) {
  if (!parent || !parent.children) return null;
  const index = parent.children.indexOf(node);
  if (index < 0) return null;
  for (let i = index + 1; i < parent.children.length; i += 1) {
    if (parent.children[i].type === 'element') return parent.children[i];
  }
  return null;
}

// A label is only a safe automatic repair when it is visible, has no for
// attribute at all (an empty for="" is still an attribute and wins in a
// parser), is not already naming another control, and the control's id
// (if any) resolves back to that same control. Anything else is a human call.
function safeLabelCandidate(label, control, context) {
  if (!label || label.type !== 'element' || label.tag !== 'label') return false;
  if ('for' in label.attrs) return false;
  if (hiddenInTree(label, context)) return false;
  if (findAll(label, LABELABLE_TAGS).some(isLabelable)) return false;
  const id = control.attrs.id;
  if (id && context.ids.get(id) !== control) return false;
  return true;
}

function snippet(source, lines, node) {
  const line = lineAtIndex(node.start, lines);
  const lineStart = lines[line - 1];
  const nextStart = lines[line];
  const lineEnd = nextStart === undefined ? source.length : nextStart - 1;
  const text = source.slice(lineStart, lineEnd).trim();
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

function makeFinding(source, lines, data) {
  return {
    id: `${data.code}:${data.key ?? data.node.start}`,
    code: data.code,
    severity: data.severity,
    title: data.title,
    detail: data.detail,
    criterion: data.criterion || null,
    element: {
      tag: data.node.tag,
      line: lineAtIndex(data.node.start, lines),
      snippet: snippet(source, lines, data.node),
    },
    fix: data.fix || null,
  };
}

function isAlertMessage(node) {
  return Boolean(node)
    && node.type === 'element'
    && (node.attrs.role === 'alert' || node.attrs['aria-live'] === 'assertive');
}

export function analyze(source) {
  const parsed = parse(source);
  if (!parsed.ok) {
    return {
      ok: false,
      reason: parsed.reason,
      bytes: parsed.bytes,
      maxBytes: parsed.maxBytes,
      findings: [],
      controls: [],
      notes: parsed.notes || [],
      doc: null,
      ids: new Map(),
    };
  }

  const { doc } = parsed;
  const lines = buildLineIndex(source);
  const context = makeContext(doc);
  const findings = [];
  const controls = [];
  const idsSeen = new Map();
  const elements = [];

  walk(doc, (node, parent) => {
    if (node.type !== 'element') return;
    elements.push({ node, parent });
    const id = node.attrs.id;
    if (id) {
      if (!idsSeen.has(id)) idsSeen.set(id, []);
      idsSeen.get(id).push(node);
    }
  });

  for (const { node, parent } of elements) {
    if (!isControl(node)) continue;
    const role = controlRole(node);
    if (!role) continue;
    if (hiddenInTree(node, context)) continue;

    const info = accessibleName(node, context);
    const group = groupLabel(node, context);
    controls.push({
      node,
      name: info.name,
      source: info.source,
      role,
      group,
      line: lineAtIndex(node.start, lines),
      announcement: describeControl(node, info, context, group),
    });

    if (!info.name) {
      const previous = previousElementSibling(parent, node);
      const labelText = previous && previous.tag === 'label'
        ? normalizeSpace(textContent(previous))
        : '';
      const canAssociate = Boolean(
        labelText && safeLabelCandidate(previous, node, context),
      );
      findings.push(makeFinding(source, lines, {
        code: 'missing-name',
        severity: 'critical',
        node,
        title: 'Control has no accessible name',
        detail: `A screen reader reaches this <${node.tag}> with no name to announce. Add a visible <label> that is associated with it.${canAssociate ? ' The label immediately before this control is a safe candidate.' : ''}`,
        criterion: 'WCAG 3.3.2 Labels or Instructions; 4.1.2 Name, Role, Value',
        fix: canAssociate
          ? { kind: 'associate-label', label: previous, control: node, labelText }
          : null,
      }));
    } else if (info.source === 'placeholder') {
      findings.push(makeFinding(source, lines, {
        code: 'placeholder-only',
        severity: 'serious',
        node,
        title: 'Placeholder is carrying the label',
        detail: `The only accessible name comes from placeholder="${info.name}". Placeholders vanish as soon as someone types and are not a substitute for a visible label. This build does not invent label text, so it needs a human decision.`,
        criterion: 'WCAG 3.3.2 Labels or Instructions',
      }));
    }

    const referenceAttributes = ['aria-labelledby', 'aria-describedby', 'aria-errormessage'];
    for (const attribute of referenceAttributes) {
      const raw = node.attrs[attribute];
      if (!raw) continue;
      const missing = raw
        .split(/\s+/)
        .filter(Boolean)
        .filter((id) => !context.ids.has(id));
      if (missing.length === 0) continue;
      findings.push(makeFinding(source, lines, {
        code: 'dangling-reference',
        severity: 'serious',
        key: `${node.start}:${attribute}`,
        node,
        title: `${attribute} points to a missing id`,
        detail: `${attribute}="${raw}" refers to ${missing.map((id) => `"${id}"`).join(', ')}, but no element has that id. The description or name will be silent.`,
        criterion: 'WCAG 1.3.1 Info and Relationships; 3.3.1 Error Identification',
      }));
    }

    // A visible error immediately after a control is strong evidence that the
    // message belongs to it. It stays a human decision: this build will not
    // attach error text to a control that still has no name.
    const error = nextElementSibling(parent, node);
    if (isAlertMessage(error) && !hiddenInTree(error, context)) {
      const errorText = normalizeSpace(textContent(error));
      const errorId = error.attrs.id;
      const associated = new Set([
        ...(node.attrs['aria-describedby'] || '').split(/\s+/).filter(Boolean),
        ...(node.attrs['aria-errormessage'] || '').split(/\s+/).filter(Boolean),
      ]);
      if (errorText && (!errorId || !associated.has(errorId))) {
        findings.push(makeFinding(source, lines, {
          code: 'unassociated-error',
          severity: 'serious',
          key: `${node.start}:error`,
          node,
          title: 'Adjacent error message is not associated',
          detail: `The ${errorId ? `message id="${errorId}"` : 'message'} immediately after this control says "${errorText}", but the control has no aria-describedby or aria-errormessage reference to it. A screen reader user may not hear the error when focus returns. This build leaves the association to a person because the control may still need a label first.`,
          criterion: 'WCAG 3.3.1 Error Identification; 1.3.1 Info and Relationships',
        }));
      }
    }
  }

  for (const [id, nodes] of idsSeen) {
    if (nodes.length < 2) continue;
    findings.push(makeFinding(source, lines, {
      code: 'duplicate-id',
      severity: 'serious',
      node: nodes[1],
      title: `Duplicate id "${id}"`,
      detail: `${nodes.length} elements share id="${id}". Labels and ARIA references resolve to the first one, so the later elements can lose their name or description.`,
      criterion: 'WCAG 4.1.1 Parsing (obsolete in WCAG 2.2; still a real association hazard)',
    }));
  }

  const groups = new Map();
  for (const { node } of elements) {
    if (node.tag !== 'input') continue;
    if (hiddenInTree(node, context)) continue;
    const type = (node.attrs.type || '').toLowerCase();
    if (type !== 'radio' && type !== 'checkbox') continue;
    const name = node.attrs.name;
    if (!name) continue;
    const key = `${type}:${name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(node);
  }
  for (const [, nodes] of groups) {
    if (nodes.length < 2) continue;
    if (groupLabel(nodes[0], context)) continue;
    findings.push(makeFinding(source, lines, {
      code: 'ungrouped-group',
      severity: 'moderate',
      node: nodes[0],
      title: 'Related controls are not grouped',
      detail: `${nodes.length} controls share name="${nodes[0].attrs.name}" but are outside a <fieldset> with a <legend>. A screen reader may read each option without the question that applies to them. This repair needs a human because the group question may not exist in the fragment.`,
      criterion: 'WCAG 1.3.1 Info and Relationships; 3.3.2 Labels or Instructions',
    }));
  }

  for (const { node, parent } of elements) {
    if (hiddenInTree(node, context)) continue;

    if (node.tag === 'button' && !('type' in node.attrs)) {
      findings.push(makeFinding(source, lines, {
        code: 'button-no-type',
        severity: 'moderate',
        node,
        title: 'Button has no explicit type',
        detail: 'Inside a form the default is submit. State type="submit" or type="button" so the behavior is intentional. This build does not guess which one you meant.',
        criterion: null,
      }));
    }

    if (node.tag === 'label') {
      if ('for' in node.attrs) {
        const target = node.attrs.for;
        if (!target) {
          findings.push(makeFinding(source, lines, {
            code: 'orphan-label',
            severity: 'serious',
            node,
            title: 'Label has an empty for attribute',
            detail: 'An empty for="" names no id, so the label is not associated with any control. Remove the attribute and associate the label explicitly.',
            criterion: 'WCAG 1.3.1 Info and Relationships; 3.3.2 Labels or Instructions',
          }));
        } else if (!context.ids.has(target)) {
          findings.push(makeFinding(source, lines, {
            code: 'orphan-label',
            severity: 'serious',
            node,
            title: `Label points to missing id "${target}"`,
            detail: `The label is visible, but for="${target}" matches no element, so the label is not associated with a control.`,
            criterion: 'WCAG 1.3.1 Info and Relationships; 3.3.2 Labels or Instructions',
          }));
        } else {
          const targetNode = context.ids.get(target);
          if (!isLabelable(targetNode)) {
            findings.push(makeFinding(source, lines, {
              code: 'orphan-label',
              severity: 'serious',
              node,
              title: `Label points to <${targetNode.tag}>, which cannot be labelled`,
              detail: `for="${target}" resolves to a <${targetNode.tag}> element. Only input (except type="hidden"), select, textarea and button accept a label, so this label names nothing.`,
              criterion: 'WCAG 1.3.1 Info and Relationships; 3.3.2 Labels or Instructions',
            }));
          }
        }
      } else {
        const wraps = findAll(node, LABELABLE_TAGS).some(isLabelable);
        const next = nextElementSibling(parent, node);
        const namesNext = Boolean(next && isLabelable(next));
        if (!wraps && !namesNext) {
          findings.push(makeFinding(source, lines, {
            code: 'orphan-label',
            severity: 'serious',
            node,
            title: 'Label names no control',
            detail: 'This label has no for attribute, wraps no labelable control, and is not immediately followed by one. Its text is visible but nothing a screen reader reaches is named by it.',
            criterion: 'WCAG 1.3.1 Info and Relationships; 3.3.2 Labels or Instructions',
          }));
        }
      }
    }
  }

  const byId = new Map();
  for (const finding of findings) {
    if (!byId.has(finding.id)) byId.set(finding.id, finding);
  }
  const unique = [...byId.values()].sort((left, right) => {
    const severity = SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity];
    if (severity !== 0) return severity;
    return left.element.line - right.element.line;
  });

  return {
    ok: true,
    reason: null,
    findings: unique,
    controls,
    notes: parsed.notes,
    doc,
    ids: context.ids,
    bytes: parsed.bytes,
    maxBytes: parsed.maxBytes,
  };
}

export function countBySeverity(findings) {
  const counts = { critical: 0, serious: 0, moderate: 0 };
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

export function fixableFindings(findings) {
  return findings.filter((finding) => finding.fix && finding.fix.kind === 'associate-label');
}

export function allLabels(doc) {
  return findAll(doc, 'label');
}
