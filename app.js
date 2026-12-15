import { analyze, countBySeverity, fixableFindings } from './src/findings.mjs';
import { repair } from './src/repair.mjs';
import { SAMPLE, SAMPLE_NAME } from './src/sample.mjs';

const MAX_BYTES = 200 * 1024;
const MAX_RENDERED_LINES = 2000;

const $ = (selector) => document.querySelector(selector);

const elements = {
  home: $('#home'),
  setup: $('.setup'),
  workbench: $('#workbench'),
  workbenchTitle: $('#workbench-title'),
  setupTitle: $('#setup-title'),
  loadSample: $('#load-sample'),
  file: $('#file'),
  pasteForm: $('#paste-form'),
  fragment: $('#fragment'),
  analyze: $('#analyze'),
  apply: $('#apply'),
  undo: $('#undo'),
  showHome: $('#show-home'),
  homeError: $('#home-error'),
  summary: $('#summary'),
  count: $('#count'),
  sourceList: $('#source-list'),
  notes: $('#notes'),
  findings: $('#findings'),
  announcements: $('#announcements'),
  changes: $('#changes'),
  copy: $('#copy'),
  downloadSource: $('#download-source'),
  downloadChangelog: $('#download-changelog'),
  live: $('#live'),
  tabs: [...document.querySelectorAll('.tab')],
};

const state = {
  original: '',
  current: '',
  baseline: null,
  changes: [],
  sourceName: '',
};

let liveTimer = null;

function announce(message) {
  window.clearTimeout(liveTimer);
  elements.live.textContent = '';
  liveTimer = window.setTimeout(() => {
    elements.live.textContent = message;
  }, 40);
}

function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

function node(tag, properties = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(properties)) {
    if (value == null) continue;
    if (key === 'class') element.className = value;
    else if (key === 'text') element.textContent = value;
    else if (key === 'dataset') Object.assign(element.dataset, value);
    else if (key in element) element[key] = value;
    else element.setAttribute(key, value);
  }
  for (const child of children) {
    if (child == null) continue;
    element.append(child);
  }
  return element;
}

function setSource(text, name) {
  if (!text.trim()) {
    showHomeError('That fragment is empty. Paste a form fragment or load the sample.');
    return false;
  }
  if (byteLength(text) > MAX_BYTES) {
    showHomeError('That fragment is over 200 KB. Announce keeps analysis in the browser and refuses larger input. Nothing was loaded.');
    return false;
  }
  elements.homeError.hidden = true;
  state.original = text;
  state.current = text;
  state.changes = [];
  state.sourceName = name;
  state.baseline = analyze(text);
  elements.home.hidden = true;
  elements.workbench.hidden = false;
  elements.pasteForm.reset();
  render();
  elements.workbenchTitle.focus({ preventScroll: true });
  elements.workbench.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  });
  return true;
}

function showHomeError(message) {
  // #home-error is role="alert", so setting its text is the announcement.
  // Also pushing the same string into the polite live region would read twice.
  elements.homeError.textContent = message;
  elements.homeError.hidden = false;
}

function sourceLines() {
  return state.current.split('\n');
}

function renderSource(lineHits) {
  const lines = sourceLines();
  const visible = lines.slice(0, MAX_RENDERED_LINES);
  const items = visible.map((line, index) => {
    const lineNumber = index + 1;
    const item = node(
      'li',
      lineHits.has(lineNumber) ? { class: 'hit' } : {},
      node('span', { class: 'ln', 'aria-hidden': 'true', text: String(lineNumber) }),
      node('code', { text: line.length ? line : ' ' }),
    );
    return item;
  });
  elements.sourceList.replaceChildren(...items);

  const notes = [];
  if (lines.length > MAX_RENDERED_LINES) {
    notes.push(`Source view shows the first ${MAX_RENDERED_LINES} of ${lines.length} lines. Analysis covers the whole fragment.`);
  }
  const seen = new Set();
  for (const note of state.baseline?.notes || []) {
    if (seen.has(note.message)) continue;
    seen.add(note.message);
    notes.push(note.message);
  }
  elements.notes.textContent = notes.join(' ');
}

function sourceLabel(source) {
  switch (source) {
    case 'aria-labelledby':
      return 'name from aria-labelledby';
    case 'aria-label':
      return 'name from aria-label';
    case 'label':
      return 'name from a label';
    case 'text':
      return 'name from button text';
    case 'value':
      return 'name from a value attribute';
    case 'implicit':
      return 'implicit native name';
    case 'title':
      return 'name from title (weak)';
    case 'alt':
      return 'name from alt text';
    case 'placeholder':
      return 'name from placeholder (needs review)';
    default:
      return 'no name found';
  }
}

function renderFindings(analysis, fixable) {
  const findings = analysis.findings;
  // The count sits inside the Findings heading, so its text is already read as
  // part of that heading. An aria-label here would make screen readers announce
  // "Findings 6 findings"; keep plain text instead.
  elements.count.textContent = String(findings.length);

  if (findings.length === 0) {
    elements.findings.replaceChildren(
      node('p', {
        class: 'muted',
        text: 'No findings from the checks this prototype implements. That is not a compliance result, and it does not cover JavaScript behavior, layout, contrast or full pages.',
      }),
    );
    return;
  }

  const fixableById = new Set(fixable.map((finding) => finding.id));
  elements.findings.replaceChildren(...findings.map((finding) => {
    const item = node('article', {
      class: 'finding',
      dataset: { severity: finding.severity },
    });
    item.append(
      node(
        'div',
        { class: 'finding-head' },
        node('span', { class: 'badge', text: finding.severity }),
        node('h4', { text: finding.title }),
      ),
      node('p', {
        class: 'target',
        text: `Line ${finding.element.line}: ${finding.element.snippet}`,
      }),
      node('p', { text: finding.detail }),
    );
    if (finding.criterion) {
      item.append(node('p', { class: 'criterion', text: finding.criterion }));
    }
    item.append(
      node('p', {
        class: fixableById.has(finding.id) ? 'fix-state' : 'fix-state manual',
        text: fixableById.has(finding.id)
          ? `Safe fix available: associate "${finding.fix.labelText}".`
          : 'Needs a human decision. No automatic repair.',
      }),
    );
    return item;
  }));
}

function renderAnnouncements(analysis) {
  if (analysis.controls.length === 0) {
    elements.announcements.replaceChildren(
      node('li', { class: 'announcement' }, node('p', { class: 'after', text: 'No form controls found in this fragment.' })),
    );
    return;
  }

  const before = state.baseline?.controls || [];
  const items = analysis.controls.map((control, index) => {
    const previous = before[index];
    const children = [
      node('p', { class: 'after', text: `"${control.announcement}"` }),
      node('p', { class: 'meta', text: `${sourceLabel(control.source)} · line ${control.line} · estimated` }),
    ];
    if (previous && previous.announcement !== control.announcement) {
      children.splice(1, 0, node('p', { class: 'before', text: `Before: "${previous.announcement}"` }));
    }
    return node('li', { class: 'announcement' }, ...children);
  });
  elements.announcements.replaceChildren(...items);
}

function renderChanges() {
  if (state.changes.length === 0) {
    elements.changes.replaceChildren(node('p', { class: 'muted', text: 'No repairs applied yet.' }));
    return;
  }
  const items = state.changes.map((change) => node(
    'li',
    {},
    node('strong', { text: change.summary }),
    node('p', { text: change.detail }),
    node('p', { text: `${change.criterion} · line ${change.line}` }),
  ));
  elements.changes.replaceChildren(
    node('ol', {}, ...items),
    node('p', {
      class: 'muted',
      text: 'Review every repair before shipping it. Announce did not check the rendered result with a screen reader.',
    }),
  );
}

function render() {
  if (!state.current) {
    elements.workbench.hidden = true;
    elements.home.hidden = false;
    return;
  }

  const analysis = analyze(state.current);
  if (!analysis.ok) {
    elements.summary.textContent = 'This fragment could not be analyzed.';
    elements.findings.replaceChildren(node('p', { class: 'muted', text: analysis.reason === 'too-large' ? 'The fragment is over the 200 KB limit.' : 'The fragment could not be parsed.' }));
    return;
  }

  const counts = countBySeverity(analysis.findings);
  const fixable = fixableFindings(analysis.findings);

  const sourceText = state.sourceName ? `${state.sourceName} · ` : '';
  elements.summary.textContent = analysis.findings.length === 0
    ? `${sourceText}No findings from the implemented checks. ${analysis.controls.length} controls estimated. Nothing is published or uploaded.`
    : `${sourceText}${analysis.findings.length} findings · ${counts.critical} critical · ${counts.serious} serious · ${counts.moderate} moderate · ${fixable.length} safe ${fixable.length === 1 ? 'fix' : 'fixes'} available`;

  elements.apply.disabled = fixable.length === 0;
  elements.apply.textContent = fixable.length > 0
    ? `Apply ${fixable.length} safe ${fixable.length === 1 ? 'fix' : 'fixes'}`
    : 'No safe fixes';
  elements.undo.disabled = state.changes.length === 0;

  const lineHits = new Set(analysis.findings.map((finding) => finding.element.line));
  renderSource(lineHits);
  renderFindings(analysis, fixable);
  renderAnnouncements(analysis);
  renderChanges();
}

// Apply and Undo disable themselves once there is nothing left to do. Browsers
// can drop focus to the document body when that happens, so move it explicitly
// to the workbench heading after the render that disabled the trigger.
function moveFocusAfterDisable(trigger) {
  if (trigger && trigger.disabled === true) {
    elements.workbenchTitle.focus({ preventScroll: true });
  }
}

function download(name, text, type) {
  try {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const link = node('a', { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    announce('Download failed in this browser. Use Copy source instead.');
    return false;
  }
}

function changelogText() {
  const lines = [
    'Announce repair changelog',
    `Source: ${state.sourceName || 'pasted fragment'}`,
    `Generated locally: ${new Date().toISOString()}`,
    'No network request was made. Review every change before shipping.',
    '',
  ];
  if (state.changes.length === 0) {
    lines.push('No repairs applied.');
  } else {
    state.changes.forEach((change, index) => {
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

function applyFixes() {
  const result = repair(state.current);
  if (!result.ok) {
    announce('The repair could not be verified, so nothing changed.');
    return;
  }
  if (result.applied === 0) {
    announce('There are no safe automatic fixes left.');
    return;
  }
  state.current = result.source;
  state.changes.push(...result.changes);
  render();
  moveFocusAfterDisable(elements.apply);
  announce(`${result.applied} safe ${result.applied === 1 ? 'repair' : 'repairs'} applied. Undo is available.`);
}

function undo() {
  if (state.changes.length === 0) return;
  state.current = state.original;
  state.changes = [];
  render();
  moveFocusAfterDisable(elements.undo);
  announce('All repairs undone. The original fragment is restored.');
}

function setView(view) {
  if (!['source', 'issues', 'preview'].includes(view)) return;
  elements.workbench.dataset.view = view;
  for (const tab of elements.tabs) {
    tab.setAttribute('aria-pressed', tab.dataset.view === view ? 'true' : 'false');
  }
}

function activateTab(tab) {
  setView(tab.dataset.view);
  announce(`${tab.textContent.trim()} panel shown.`);
}

elements.loadSample.addEventListener('click', () => {
  if (setSource(SAMPLE, SAMPLE_NAME)) {
    announce(`Sample loaded. ${state.baseline.findings.length} findings.`);
  }
});

elements.pasteForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = elements.fragment.value;
  if (!text.trim()) {
    showHomeError('Paste a form fragment first.');
    elements.fragment.focus();
    return;
  }
  if (setSource(text, 'pasted fragment')) {
    announce(`Fragment analyzed. ${state.baseline.findings.length} findings.`);
  }
});

elements.file.addEventListener('change', async () => {
  const [file] = elements.file.files;
  if (!file) return;
  if (file.size > MAX_BYTES) {
    showHomeError('That file is over 200 KB. Nothing was loaded.');
    elements.file.value = '';
    return;
  }
  try {
    const text = await file.text();
    if (setSource(text, file.name)) {
      announce(`${file.name} analyzed. ${state.baseline.findings.length} findings.`);
    }
  } catch {
    showHomeError('That file could not be read. Try pasting the fragment instead.');
  }
  elements.file.value = '';
});

elements.apply.addEventListener('click', applyFixes);
elements.undo.addEventListener('click', undo);

elements.showHome.addEventListener('click', () => {
  elements.home.hidden = false;
  elements.setupTitle.focus({ preventScroll: true });
  // Scroll the setup section, not the top of the hero: the focused heading has
  // to be in view, and it sits at the bottom of the home section.
  elements.setup.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  });
  announce('Setup and scope shown.');
});

elements.copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.current);
    announce('Source copied to the clipboard.');
  } catch {
    announce('Copy failed. Select the source text and copy it manually.');
  }
});

elements.downloadSource.addEventListener('click', () => {
  if (download('announce-fragment.html', state.current, 'text/html;charset=utf-8')) {
    announce('Fragment download started.');
  }
});

elements.downloadChangelog.addEventListener('click', () => {
  if (download('announce-changelog.txt', changelogText(), 'text/plain;charset=utf-8')) {
    announce('Changelog download started.');
  }
});

for (const tab of elements.tabs) {
  tab.addEventListener('click', () => {
    activateTab(tab);
  });
  tab.addEventListener('keydown', (event) => {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = elements.tabs.indexOf(tab);
    let nextIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = elements.tabs.length - 1;
    else {
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      nextIndex = (index + direction + elements.tabs.length) % elements.tabs.length;
    }
    const next = elements.tabs[nextIndex];
    next.focus();
    activateTab(next);
  });
}

setView('source');
elements.fragment.value = '';
