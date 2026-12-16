// A small, tolerant HTML tokenizer/tree builder for form fragments.
// It is deliberately not a browser parser. It models the parts of a fragment
// that matter for labels, names and structure, records source ranges so repairs
// can be byte-preserving, and reports where it had to recover.

export const MAX_INPUT_BYTES = 200 * 1024;

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link',
  'meta', 'param', 'source', 'track', 'wbr',
]);

// Content of these elements is ignored completely for analysis.
const RAW_SKIP = new Set(['script', 'style', 'template']);

// Content of these elements is text, never markup.
const RAW_TEXT = new Set(['textarea', 'title']);

const CLOSES_PARAGRAPH = new Set([
  'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset',
  'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table',
  'ul',
]);

const AUTO_CLOSE_SAME = new Set(['li', 'option', 'dt', 'dd', 'tr', 'td', 'th']);

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '\u00a9',
  reg: '\u00ae',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
};

export function decodeEntities(input) {
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const number = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(number) || number <= 0 || number > 0x10ffff) return match;
      try {
        return String.fromCodePoint(number);
      } catch {
        return match;
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

export function byteLength(value) {
  return new TextEncoder().encode(value).length;
}

export function lineOf(source, index) {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

// Analysis asks for the line of every control and every finding. Scanning from
// the start each time is O(n*m) on a 200 KB fragment, so callers that need more
// than one lookup build the line-start table once and binary-search it.
export function buildLineIndex(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

export function lineAtIndex(index, starts) {
  let low = 0;
  let high = starts.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (starts[middle] <= index) low = middle + 1;
    else high = middle - 1;
  }
  return high + 1;
}

function readCloseTag(source, start) {
  let i = start + 2;
  const nameStart = i;
  while (i < source.length && /[^\s>]/.test(source[i])) i += 1;
  const tag = source.slice(nameStart, i).toLowerCase();
  if (!tag) return null;
  const gt = source.indexOf('>', i);
  return { tag, end: gt === -1 ? source.length : gt + 1 };
}

function readOpenTag(source, start) {
  let i = start + 1;
  const nameStart = i;
  while (i < source.length && /[^\s/>]/.test(source[i])) i += 1;
  const tag = source.slice(nameStart, i).toLowerCase();
  const attrs = {};
  const attrList = [];
  let selfClosing = false;
  let end = -1;

  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (i >= source.length) break;
    if (source[i] === '>') {
      end = i + 1;
      break;
    }
    if (source[i] === '/' && source[i + 1] === '>') {
      selfClosing = true;
      end = i + 2;
      break;
    }
    if (source[i] === '/') {
      i += 1;
      continue;
    }
    const attrStart = i;
    while (i < source.length && /[^\s=/>]/.test(source[i])) i += 1;
    const rawName = source.slice(attrStart, i);
    if (!rawName) {
      i += 1;
      continue;
    }
    let value = '';
    let valueStart = i;
    let valueEnd = i;
    let j = i;
    while (j < source.length && /\s/.test(source[j])) j += 1;
    if (source[j] === '=') {
      j += 1;
      while (j < source.length && /\s/.test(source[j])) j += 1;
      if (source[j] === '"' || source[j] === "'") {
        const quote = source[j];
        const vStart = j + 1;
        let vEnd = source.indexOf(quote, vStart);
        if (vEnd === -1) vEnd = source.length;
        value = decodeEntities(source.slice(vStart, vEnd));
        valueStart = vStart;
        valueEnd = vEnd;
        j = Math.min(vEnd + 1, source.length);
      } else {
        const vStart = j;
        while (j < source.length && /[^\s>]/.test(source[j])) j += 1;
        value = decodeEntities(source.slice(vStart, j));
        valueStart = vStart;
        valueEnd = j;
      }
    }
    const attr = {
      name: rawName.toLowerCase(),
      rawName,
      value,
      start: attrStart,
      valueStart,
      valueEnd,
    };
    attrList.push(attr);
    if (!(attr.name in attrs)) attrs[attr.name] = value;
    i = Math.max(j, attrStart + 1);
  }

  if (end === -1) end = source.length;
  return {
    type: 'element',
    tag,
    attrs,
    attrList,
    selfClosing,
    start,
    openEnd: end,
    terminated: end > start && source[end - 1] === '>',
    children: [],
    end,
  };
}

export function parse(source, options = {}) {
  if (typeof source !== 'string') throw new TypeError('parse expects a string');
  const maxBytes = options.maxBytes ?? MAX_INPUT_BYTES;
  const bytes = byteLength(source);
  if (bytes > maxBytes) {
    return { ok: false, reason: 'too-large', bytes, maxBytes, doc: null, notes: [] };
  }

  const doc = { type: 'root', children: [], start: 0, end: source.length };
  const stack = [doc];
  const notes = [];
  let i = 0;

  const current = () => stack[stack.length - 1];

  const popTo = (index, end) => {
    for (let s = stack.length - 1; s >= index; s -= 1) {
      stack[s].end = s === index ? end : Math.min(stack[s].end, end);
    }
    stack.length = index;
  };

  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const close = source.indexOf('-->', i + 4);
      i = close === -1 ? source.length : close + 3;
      continue;
    }
    if (source[i] === '<' && source[i + 1] === '!') {
      const gt = source.indexOf('>', i + 2);
      i = gt === -1 ? source.length : gt + 1;
      continue;
    }
    if (source[i] === '<' && source[i + 1] === '/') {
      const close = readCloseTag(source, i);
      if (!close) {
        i += 2;
        continue;
      }
      let match = -1;
      for (let s = stack.length - 1; s >= 1; s -= 1) {
        if (stack[s].tag === close.tag) {
          match = s;
          break;
        }
      }
      if (match === -1) {
        notes.push({
          code: 'stray-close',
          message: `Ignored a closing </${close.tag}> with no matching open element.`,
          start: i,
        });
      } else {
        popTo(match, close.end);
      }
      i = close.end;
      continue;
    }
    if (source[i] === '<' && /[a-zA-Z]/.test(source[i + 1] || '')) {
      const element = readOpenTag(source, i);
      if (!element.terminated) {
        notes.push({
          code: 'unterminated-tag',
          message: `The opening <${element.tag}> tag does not end with ">".`,
          start: i,
        });
      }

      if (RAW_SKIP.has(element.tag) || RAW_TEXT.has(element.tag)) {
        const closeExpression = new RegExp(`</${element.tag}\\s*>`, 'i');
        const rest = source.slice(element.openEnd);
        const found = closeExpression.exec(rest);
        const contentEnd = found ? element.openEnd + found.index : source.length;
        const closeEnd = found ? contentEnd + found[0].length : source.length;
        if (RAW_TEXT.has(element.tag)) {
          element.children.push({
            type: 'text',
            text: decodeEntities(source.slice(element.openEnd, contentEnd)),
            start: element.openEnd,
            end: contentEnd,
          });
        } else {
          notes.push({
            code: 'stripped',
            message: `Removed <${element.tag}> content from analysis. It is never rendered.`,
            start: i,
          });
        }
        element.end = closeEnd;
        current().children.push(element);
        i = closeEnd;
        continue;
      }

      while (stack.length > 1) {
        const top = current();
        const closesParagraph = top.tag === 'p' && CLOSES_PARAGRAPH.has(element.tag);
        const closesSame = top.tag === element.tag && AUTO_CLOSE_SAME.has(element.tag);
        if (!closesParagraph && !closesSame) break;
        popTo(stack.length - 1, i);
      }

      if (VOID_ELEMENTS.has(element.tag) || element.selfClosing) {
        current().children.push(element);
        i = element.openEnd;
        continue;
      }

      current().children.push(element);
      stack.push(element);
      i = element.openEnd;
      continue;
    }

    let next = source.indexOf('<', i + 1);
    if (next === -1) next = source.length;
    const text = source.slice(i, next);
    if (text) {
      current().children.push({
        type: 'text',
        text: decodeEntities(text),
        start: i,
        end: next,
      });
    }
    i = next;
  }

  const end = source.length;
  for (let s = 1; s < stack.length; s += 1) {
    stack[s].end = end;
    notes.push({
      code: 'unclosed',
      message: `<${stack[s].tag}> was not closed; it ends at the end of the fragment.`,
      start: stack[s].start,
    });
  }

  return { ok: true, reason: null, bytes, maxBytes, doc, notes };
}

export function walk(node, visit, parent = null) {
  if (!node || (node.type !== 'root' && node.type !== 'element')) return;
  for (const child of node.children) {
    if (child.type === 'element') {
      visit(child, node);
      walk(child, visit, node);
    } else {
      visit(child, node);
    }
  }
}

export function findAll(doc, tags) {
  const wanted = new Set(Array.isArray(tags) ? tags : [tags]);
  const found = [];
  walk(doc, (node) => {
    if (node.type === 'element' && wanted.has(node.tag)) found.push(node);
  });
  return found;
}

export function isHidden(element) {
  if (!element || element.type !== 'element') return false;
  if ('hidden' in element.attrs) return true;
  if (element.attrs['aria-hidden'] === 'true') return true;
  const style = element.attrs.style || '';
  return /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(style);
}

export function textContent(node, options = {}) {
  const skipHidden = options.skipHidden !== false;
  let output = '';
  const visit = (currentNode) => {
    if (!currentNode) return;
    if (currentNode.type === 'text') {
      output += currentNode.text;
      return;
    }
    if (currentNode.type !== 'root' && currentNode.type !== 'element') return;
    if (currentNode.type === 'element' && skipHidden && isHidden(currentNode)) return;
    for (const child of currentNode.children) visit(child);
  };
  visit(node);
  return output;
}
