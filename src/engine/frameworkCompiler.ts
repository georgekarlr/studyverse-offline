import { LOCAL_GAME_RESPONSE_NORMALIZER } from './localHtmlModuleSdk';
import { STARTER_ANSWER_CONTROLS } from './starterAnswerControls';
import type { GameFrameworkId, StudyItemType } from '../types/study';
import { REACT_SANDBOX_IIFE } from './reactSandboxRuntime';

export interface GameFrameworkInfo {
  id: GameFrameworkId;
  name: string;
  tagline: string;
  description: string;
  entrySignature: string;
}

export const GAME_FRAMEWORKS: GameFrameworkInfo[] = [
  {
    id: 'vanilla',
    name: 'Vanilla JS (HTML / DOM)',
    tagline: 'Zero-overhead DOM & CSS',
    description:
      'Direct browser DOM elements, inline CSS, and event listeners via renderGame(ctx). Ideal for lightweight custom cards and board layouts.',
    entrySignature: 'function renderGame(ctx) { /* ctx.item, ctx.container, ctx.submit */ }',
  },
  {
    id: 'react',
    name: 'React 19 (JSX + Hooks)',
    tagline: 'Components, JSX & useState',
    description:
      'Write declarative React components with JSX syntax and hooks (useState, useEffect, useMemo, useRef) compiled offline inside the sandbox.',
    entrySignature: 'function Game({ item, submit }) { return <div>...</div>; }',
  },
  {
    id: 'canvas2d',
    name: 'HTML5 Canvas 2D',
    tagline: '60fps 2D Game Loop & Drawing',
    description:
      'Pre-scaled HiDPI 2D canvas with animation frames, pointer hit detection, and keyboard controls for arcade-style educational games.',
    entrySignature: 'function renderGame(ctx) { /* ctx.canvas, ctx.g, ctx.onFrame, ctx.onPointer */ }',
  },
  {
    id: 'web_components',
    name: 'Web Components (Shadow DOM)',
    tagline: 'Custom Elements & Scoped CSS',
    description:
      'Standards-based <study-game> Custom Element class with encapsulated Shadow DOM styling and clean lifecycle callbacks.',
    entrySignature: 'class StudyGameElement extends HTMLElement { connectedCallback() { ... } }',
  },
];

export function getFrameworkInfo(framework: GameFrameworkId): GameFrameworkInfo {
  return GAME_FRAMEWORKS.find((f) => f.id === framework) ?? GAME_FRAMEWORKS[0];
}

/* -------------------------------------------------------------------------- */
/* OFFLINE JSX-TO-JS TRANSPILER (PURE TYPESCRIPT, ZERO EXTERNAL DEPS)        */
/* -------------------------------------------------------------------------- */

const EXPR_PREFIX_WORDS = new Set([
  'return',
  'throw',
  'case',
  'default',
  'yield',
  'await',
  'typeof',
  'void',
  'delete',
  'else',
  'do',
  'export',
]);

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

function isTagNamePart(ch: string): boolean {
  return /[A-Za-z0-9_$.-]/.test(ch);
}

function normalizeJsxText(raw: string): string {
  // Standard JSX whitespace normalization across lines
  const lines = raw.split(/\r?\n/);
  if (lines.length === 1) {
    return raw;
  }
  const processed: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/\t/g, ' ');
    if (i > 0) line = line.replace(/^ +/, '');
    if (i < lines.length - 1) line = line.replace(/ +$/, '');
    if (line.length > 0) processed.push(line);
  }
  return processed.join(' ');
}

export function transpileJsx(source: string): string {
  let pos = 0;
  const len = source.length;
  let lastSignificantToken = '';

  function skipWs(input: string, idx: number): number {
    while (idx < input.length && /\s/.test(input[idx])) idx++;
    return idx;
  }

  function readBalancedBrace(startIdx: number): { content: string; end: number } {
    // startIdx points to '{'
    let i = startIdx + 1;
    let depth = 1;
    while (i < len && depth > 0) {
      const ch = source[i];
      if (ch === "'" || ch === '"' || ch === '`') {
        i = skipStringOrTemplate(i);
        continue;
      }
      if (ch === '/' && source[i + 1] === '/') {
        while (i < len && source[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && source[i + 1] === '*') {
        i += 2;
        while (i < len && !(source[i] === '*' && source[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      i++;
    }
    return {
      content: source.slice(startIdx + 1, i - 1),
      end: i,
    };
  }

  function skipStringOrTemplate(startIdx: number): number {
    const quote = source[startIdx];
    let i = startIdx + 1;
    while (i < len) {
      const ch = source[i];
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (quote === '`' && ch === '$' && source[i + 1] === '{') {
        const { end } = readBalancedBrace(i + 1);
        i = end;
        continue;
      }
      if (ch === quote) {
        return i + 1;
      }
      i++;
    }
    return len;
  }

  function canStartJsx(prevTok: string): boolean {
    if (!prevTok) return true;
    if (EXPR_PREFIX_WORDS.has(prevTok)) return true;
    return [
      '(',
      '[',
      '{',
      ',',
      ':',
      ';',
      '?',
      '!',
      '&',
      '|',
      '=',
      '=>',
      '+',
      '-',
      '*',
      '/',
      '%',
      '^',
      '~',
      '&&',
      '||',
      '??',
    ].includes(prevTok);
  }

  function parseJsxElement(startIdx: number): { code: string; end: number } | null {
    if (source[startIdx] !== '<') return null;
    let i = startIdx + 1;

    let tagName = '';
    if (source[i] === '>') {
      // Fragment <>
      i++;
    } else if (isIdentStart(source[i] ?? '')) {
      const nameStart = i;
      while (i < len && isTagNamePart(source[i])) i++;
      tagName = source.slice(nameStart, i);
      // Must be followed by whitespace, '>', or '/'
      const nextCh = source[i];
      if (nextCh !== '>' && nextCh !== '/' && !/\s/.test(nextCh ?? '')) {
        return null;
      }
    } else {
      return null;
    }

    const propsParts: string[] = [];
    const spreads: string[] = [];
    let currentObjEntries: string[] = [];

    const flushEntries = () => {
      if (currentObjEntries.length > 0) {
        propsParts.push(`{ ${currentObjEntries.join(', ')} }`);
        currentObjEntries = [];
      }
    };

    let selfClosing = false;

    if (tagName !== '') {
      while (i < len) {
        i = skipWs(source, i);
        if (source[i] === '/' && source[i + 1] === '>') {
          selfClosing = true;
          i += 2;
          break;
        }
        if (source[i] === '>') {
          i++;
          break;
        }
        if (source[i] === '{' && source.slice(i + 1, i + 4) === '...') {
          const { content, end } = readBalancedBrace(i);
          flushEntries();
          spreads.push(transpileJsx(content.slice(3).trim()));
          propsParts.push(spreads[spreads.length - 1]);
          i = end;
          continue;
        }
        if (!isIdentStart(source[i] ?? '')) {
          return null;
        }
        const attrStart = i;
        while (i < len && /[A-Za-z0-9_$-]/.test(source[i])) i++;
        const attrName = source.slice(attrStart, i);
        i = skipWs(source, i);

        let attrVal = 'true';
        if (source[i] === '=') {
          i = skipWs(source, i + 1);
          if (source[i] === '"' || source[i] === "'") {
            const endStr = skipStringOrTemplate(i);
            attrVal = source.slice(i, endStr);
            i = endStr;
          } else if (source[i] === '{') {
            const { content, end } = readBalancedBrace(i);
            attrVal = `(${transpileJsx(content)})`;
            i = end;
          } else {
            return null;
          }
        }
        currentObjEntries.push(`${JSON.stringify(attrName)}: ${attrVal}`);
      }
    }

    flushEntries();

    let propsExpr = 'null';
    if (propsParts.length === 1) {
      propsExpr = propsParts[0];
    } else if (propsParts.length > 1) {
      propsExpr = `Object.assign({}, ${propsParts.join(', ')})`;
    }

    const children: string[] = [];

    if (!selfClosing) {
      let textStart = i;
      while (i < len) {
        if (source[i] === '<' && source[i + 1] === '/') {
          // Closing tag
          if (i > textStart) {
            const txt = normalizeJsxText(source.slice(textStart, i));
            if (txt.trim().length > 0 || (txt.length > 0 && !txt.includes('\n'))) {
              children.push(JSON.stringify(txt));
            }
          }
          i += 2;
          if (tagName === '') {
            i = skipWs(source, i);
            if (source[i] !== '>') return null;
            i++;
          } else {
            const closeStart = i;
            while (i < len && isTagNamePart(source[i])) i++;
            const closeName = source.slice(closeStart, i);
            if (closeName !== tagName) return null;
            i = skipWs(source, i);
            if (source[i] !== '>') return null;
            i++;
          }
          break;
        }

        if (source[i] === '<') {
          const child = parseJsxElement(i);
          if (child) {
            if (i > textStart) {
              const txt = normalizeJsxText(source.slice(textStart, i));
              if (txt.trim().length > 0) {
                children.push(JSON.stringify(txt));
              }
            }
            children.push(child.code);
            i = child.end;
            textStart = i;
            continue;
          }
        }

        if (source[i] === '{') {
          if (i > textStart) {
            const txt = normalizeJsxText(source.slice(textStart, i));
            if (txt.trim().length > 0 || (txt.length > 0 && !txt.includes('\n'))) {
              children.push(JSON.stringify(txt));
            }
          }
          const { content, end } = readBalancedBrace(i);
          const trimmed = content.trim();
          // Skip pure JSX comments {/* ... */}
          if (trimmed.length > 0 && !(trimmed.startsWith('/*') && trimmed.endsWith('*/'))) {
            children.push(transpileJsx(content));
          }
          i = end;
          textStart = i;
          continue;
        }

        i++;
      }
    }

    const tagExpr =
      tagName === ''
        ? 'React.Fragment'
        : /^[a-z]/.test(tagName)
        ? JSON.stringify(tagName)
        : tagName;

    const args = [tagExpr, propsExpr, ...children];
    return {
      code: `React.createElement(${args.join(', ')})`,
      end: i,
    };
  }

  let out = '';
  while (pos < len) {
    const ch = source[pos];

    // Comments
    if (ch === '/' && source[pos + 1] === '/') {
      const start = pos;
      while (pos < len && source[pos] !== '\n') pos++;
      out += source.slice(start, pos);
      continue;
    }
    if (ch === '/' && source[pos + 1] === '*') {
      const start = pos;
      pos += 2;
      while (pos < len && !(source[pos] === '*' && source[pos + 1] === '/')) pos++;
      pos += 2;
      out += source.slice(start, pos);
      continue;
    }

    // String / Template literals
    if (ch === "'" || ch === '"') {
      const end = skipStringOrTemplate(pos);
      out += source.slice(pos, end);
      lastSignificantToken = 'STR';
      pos = end;
      continue;
    }
    if (ch === '`') {
      // Transpile expressions inside ${...}
      let result = '`';
      pos++;
      while (pos < len) {
        if (source[pos] === '\\') {
          result += source.slice(pos, pos + 2);
          pos += 2;
          continue;
        }
        if (source[pos] === '$' && source[pos + 1] === '{') {
          const { content, end } = readBalancedBrace(pos + 1);
          result += '${' + transpileJsx(content) + '}';
          pos = end;
          continue;
        }
        if (source[pos] === '`') {
          result += '`';
          pos++;
          break;
        }
        result += source[pos];
        pos++;
      }
      out += result;
      lastSignificantToken = 'STR';
      continue;
    }

    // Potential JSX
    if (ch === '<' && canStartJsx(lastSignificantToken)) {
      const jsx = parseJsxElement(pos);
      if (jsx) {
        out += jsx.code;
        pos = jsx.end;
        lastSignificantToken = ')';
        continue;
      }
    }

    // Track tokens
    if (/\s/.test(ch)) {
      out += ch;
      pos++;
      continue;
    }

    if (isIdentStart(ch)) {
      const start = pos;
      while (pos < len && isIdentPart(source[pos])) pos++;
      const word = source.slice(start, pos);
      out += word;
      lastSignificantToken = word;
      continue;
    }

    if (/[0-9]/.test(ch)) {
      const start = pos;
      while (pos < len && /[0-9.xXa-fA-F_]/.test(source[pos])) pos++;
      out += source.slice(start, pos);
      lastSignificantToken = 'NUM';
      continue;
    }

    // Multi-char operators
    const three = source.slice(pos, pos + 3);
    const two = source.slice(pos, pos + 2);
    if (three === '===') {
      out += three;
      lastSignificantToken = three;
      pos += 3;
      continue;
    }
    if (['=>', '&&', '||', '??', '==', '!=', '<=', '>='].includes(two)) {
      out += two;
      lastSignificantToken = two;
      pos += 2;
      continue;
    }

    out += ch;
    lastSignificantToken = ch;
    pos++;
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* FRAMEWORK + SINGLE STUDY ITEM TYPE STARTER CODE GENERATORS                 */
/* -------------------------------------------------------------------------- */

function resolveSingleType(supportedTypes: StudyItemType | StudyItemType[]): StudyItemType {
  return Array.isArray(supportedTypes)
    ? supportedTypes[0] ?? 'multiple_choice'
    : supportedTypes;
}

export function generateModuleStarterCode(
  framework: GameFrameworkId,
  supportedTypes: StudyItemType | StudyItemType[]
): string {
  const itemType = resolveSingleType(supportedTypes);

  if (framework === 'react') {
    return generateReactTemplate(itemType);
  }
  if (framework === 'canvas2d') {
    return generateCanvas2DTemplate(itemType);
  }
  if (framework === 'web_components') {
    return generateWebComponentTemplate(itemType);
  }
  return generateVanillaTemplate(itemType);
}

function generateVanillaTemplate(itemType: StudyItemType): string {
  const header = `// Web Framework: Vanilla JS (HTML / DOM)
// Supported Study Item Type: ${itemType}
// Entry: function renderGame(ctx)
// ctx.item -> { item_type, content } | ctx.container -> HTMLElement | ctx.submit(answer)`;

  if (itemType === 'multiple_choice') {
    return `${header}

function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

  const title = document.createElement('h3');
  title.style.cssText = 'margin:0;font-size:18px;font-weight:700;color:#f8fafc;';
  title.textContent = c.question || 'Multiple Choice';
  wrap.appendChild(title);

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;';

  (c.options || []).forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'padding:14px;border-radius:10px;border:2px solid #334155;background:#1e293b;color:#f8fafc;font-weight:600;text-align:left;cursor:pointer;';
    btn.textContent = (idx + 1) + '. ' + opt.text;
    btn.onclick = () => submit({ kind: 'single_choice', choiceId: opt.id });
    grid.appendChild(btn);
  });

  wrap.appendChild(grid);
  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'multiple_select') {
    return `${header}

function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const selected = new Set();
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

  const title = document.createElement('h3');
  title.style.cssText = 'margin:0;font-size:18px;font-weight:700;color:#f8fafc;';
  title.textContent = c.question || 'Multiple Select';
  wrap.appendChild(title);

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;';

  (c.options || []).forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.cssText = 'padding:14px;border-radius:10px;border:2px solid #334155;background:#1e293b;color:#f8fafc;font-weight:600;text-align:left;cursor:pointer;';
    btn.textContent = (idx + 1) + '. ' + opt.text;
    btn.onclick = () => {
      if (selected.has(opt.id)) {
        selected.delete(opt.id);
        btn.style.borderColor = '#334155';
        btn.style.background = '#1e293b';
      } else {
        selected.add(opt.id);
        btn.style.borderColor = '#818cf8';
        btn.style.background = '#312e81';
      }
    };
    grid.appendChild(btn);
  });
  wrap.appendChild(grid);

  const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.textContent = 'Submit Selection';
  submitBtn.style.cssText = 'align-self:flex-start;padding:10px 18px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer;';
  submitBtn.onclick = () => submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });
  wrap.appendChild(submitBtn);

  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  let revealed = false;
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

  const card = document.createElement('button');
  card.type = 'button';
  card.style.cssText = 'padding:24px;border-radius:12px;border:2px solid #4f46e5;background:#1e293b;color:#f8fafc;font-size:17px;font-weight:600;text-align:center;cursor:pointer;';
  card.textContent = (c.front || '') + ' (Click to flip)';
  card.onclick = () => {
    revealed = !revealed;
    card.textContent = revealed ? (c.back || '') : (c.front || '');
  };
  wrap.appendChild(card);

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.textContent = 'Mark Reviewed';
  doneBtn.style.cssText = 'align-self:flex-start;padding:10px 18px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer;';
  doneBtn.onclick = () => submit({ kind: 'flashcard', reviewed: true });
  wrap.appendChild(doneBtn);

  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'short_answer' || itemType === 'fill_blank') {
    return `${header}

function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:14px;';

  const title = document.createElement('h3');
  title.style.cssText = 'margin:0;font-size:18px;font-weight:700;color:#f8fafc;';
  title.textContent = c.question || c.prompt || 'Enter Answer';
  wrap.appendChild(title);

  const blanks = c.blanks || [{ id: 'b1', placeholder: c.placeholder || 'Type answer...' }];
  const inputs = blanks.map((b) => {
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = b.placeholder || 'Type your answer...';
    input.style.cssText = 'padding:10px 12px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:15px;';
    wrap.appendChild(input);
    return input;
  });

  const go = document.createElement('button');
  go.type = 'button';
  go.textContent = 'Submit Answer';
  go.style.cssText = 'align-self:flex-start;padding:10px 18px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer;';
  go.onclick = () => {
    submit({ kind: 'exact_text', answers: inputs.map((el) => el.value) });
  };
  wrap.appendChild(go);

  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'ordering') {
    return `${header}

function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const order = (c.choices || []).map((ch) => ch.id);
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:12px;';

  const title = document.createElement('h3');
  title.style.cssText = 'margin:0;font-size:18px;font-weight:700;color:#f8fafc;';
  title.textContent = c.prompt || 'Arrange in Order';
  wrap.appendChild(title);

  const list = document.createElement('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:8px;';

  const renderRows = () => {
    list.innerHTML = '';
    order.forEach((id, idx) => {
      const ch = (c.choices || []).find((x) => x.id === id);
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:#1e293b;border:1px solid #334155;';

      const label = document.createElement('span');
      label.textContent = (idx + 1) + '. ' + (ch ? ch.label : id);
      row.appendChild(label);

      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = 'Move Up';
      up.disabled = idx === 0;
      up.style.cssText = 'padding:4px 10px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#f8fafc;cursor:pointer;';
      up.onclick = () => {
        const tmp = order[idx - 1];
        order[idx - 1] = order[idx];
        order[idx] = tmp;
        renderRows();
      };
      row.appendChild(up);
      list.appendChild(row);
    });
  };
  renderRows();
  wrap.appendChild(list);

  const go = document.createElement('button');
  go.type = 'button';
  go.textContent = 'Submit Order';
  go.style.cssText = 'align-self:flex-start;padding:10px 18px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer;';
  go.onclick = () => submit({ kind: 'sequence_order', order: order });
  wrap.appendChild(go);

  container.appendChild(wrap);
}
`;
  }

  // Matching
  return `${header}

function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:12px;';

  const title = document.createElement('h3');
  title.style.cssText = 'margin:0;font-size:18px;font-weight:700;color:#f8fafc;';
  title.textContent = 'Match Each Pair';
  wrap.appendChild(title);

  const leftItems = (c.left || []);
  const rightItems = (c.right || []);

  const chosen = {};
  let activeLeft = null;

  const cols = document.createElement('div');
  cols.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:12px;';
  const lCol = document.createElement('div');
  const rCol = document.createElement('div');
  lCol.style.cssText = rCol.style.cssText = 'display:flex;flex-direction:column;gap:8px;';

  leftItems.forEach((l) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = l.label;
    b.style.cssText = 'padding:10px;border-radius:8px;border:2px solid #334155;background:#1e293b;color:#f8fafc;cursor:pointer;';
    b.onclick = () => { activeLeft = l.id; };
    lCol.appendChild(b);
  });

  rightItems.forEach((r) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = r.label;
    b.style.cssText = 'padding:10px;border-radius:8px;border:2px solid #334155;background:#1e293b;color:#f8fafc;cursor:pointer;';
    b.onclick = () => {
      if (!activeLeft) return;
      chosen[activeLeft] = r.id;
      b.textContent = r.label + ' <- ' + activeLeft;
      b.style.borderColor = '#818cf8';
      activeLeft = null;
    };
    rCol.appendChild(b);
  });

  cols.append(lCol, rCol);
  wrap.appendChild(cols);

  const go = document.createElement('button');
  go.type = 'button';
  go.textContent = 'Submit Pairs';
  go.style.cssText = 'align-self:flex-start;padding:10px 18px;border-radius:8px;border:0;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer;';
  go.onclick = () => {
    submit({ kind: 'matching_pairs', pairs: Object.entries(chosen).map(([left, right]) => ({ left, right })) });
  };
  wrap.appendChild(go);
  container.appendChild(wrap);
}
`;
}

function generateReactTemplate(itemType: StudyItemType): string {
  const header = `// Web Framework: React 19 (JSX + Hooks)
// Supported Study Item Type: ${itemType}
// Entry: function Game({ item, submit }) — React, useState, useEffect, useMemo are available globally.`;

  if (itemType === 'multiple_choice') {
    return `${header}

function Game({ item, submit }) {
  const c = item.content || {};
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
        {c.question || 'Multiple Choice'}
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {(c.options || []).map((opt, idx) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => submit({ kind: 'single_choice', choiceId: opt.id })}
            style={{
              padding: 14,
              borderRadius: 10,
              border: '2px solid #334155',
              background: '#1e293b',
              color: '#f8fafc',
              fontWeight: 600,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            {idx + 1}. {opt.text}
          </button>
        ))}
      </div>
    </div>
  );
}
`;
  }

  if (itemType === 'multiple_select') {
    return `${header}

function Game({ item, submit }) {
  const c = item.content || {};
  const [selectedIds, setSelectedIds] = useState([]);

  const toggleId = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
        {c.question || 'Multiple Select'}
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {(c.options || []).map((opt, idx) => {
          const active = selectedIds.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggleId(opt.id)}
              style={{
                padding: 14,
                borderRadius: 10,
                border: active ? '2px solid #818cf8' : '2px solid #334155',
                background: active ? '#312e81' : '#1e293b',
                color: '#f8fafc',
                fontWeight: 600,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              {idx + 1}. {opt.text}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => submit({ kind: 'multiple_select', choiceIds: selectedIds })}
        style={{
          alignSelf: 'flex-start',
          padding: '10px 18px',
          borderRadius: 8,
          border: 0,
          background: '#4f46e5',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Submit Selection ({selectedIds.length})
      </button>
    </div>
  );
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

function Game({ item, submit }) {
  const c = item.content || {};
  const [flipped, setFlipped] = useState(false);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        style={{
          padding: 24,
          borderRadius: 12,
          border: '2px solid #4f46e5',
          background: '#1e293b',
          color: '#f8fafc',
          fontSize: 17,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        {flipped ? c.back : c.front + ' (Click to flip)'}
      </button>
      <button
        type="button"
        onClick={() => submit({ kind: 'flashcard', reviewed: true })}
        style={{
          alignSelf: 'flex-start',
          padding: '10px 18px',
          borderRadius: 8,
          border: 0,
          background: '#4f46e5',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Mark as Reviewed
      </button>
    </div>
  );
}
`;
  }

  if (itemType === 'short_answer' || itemType === 'fill_blank') {
    return `${header}

function Game({ item, submit }) {
  const c = item.content || {};
  const blanks = c.blanks || [{ id: 'b1', placeholder: c.placeholder || 'Type answer...' }];
  const [answers, setAnswers] = useState(() => blanks.map(() => ''));

  const updateBlank = (idx, val) => {
    setAnswers((prev) => prev.map((a, i) => (i === idx ? val : a)));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
        {c.question || c.prompt || 'Enter Answer'}
      </h3>
      {blanks.map((b, idx) => (
        <input
          key={b.id || idx}
          type="text"
          value={answers[idx] || ''}
          onChange={(e) => updateBlank(idx, e.target.value)}
          placeholder={b.placeholder || 'Blank #' + (idx + 1)}
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            border: '1px solid #475569',
            background: '#0f172a',
            color: '#f8fafc',
            fontSize: 15,
          }}
        />
      ))}
      <button
        type="button"
        onClick={() => submit({ kind: 'exact_text', answers })}
        style={{
          alignSelf: 'flex-start',
          padding: '10px 18px',
          borderRadius: 8,
          border: 0,
          background: '#4f46e5',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Submit Answer
      </button>
    </div>
  );
}
`;
  }

  if (itemType === 'ordering') {
    return `${header}

function Game({ item, submit }) {
  const c = item.content || {};
  const [order, setOrder] = useState(() => (c.choices || []).map((x) => x.id));

  const moveUp = (idx) => {
    if (idx === 0) return;
    setOrder((prev) => {
      const next = [...prev];
      const tmp = next[idx - 1];
      next[idx - 1] = next[idx];
      next[idx] = tmp;
      return next;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
        {c.prompt || 'Order Sequence'}
      </h3>
      {order.map((id, idx) => {
        const ch = (c.choices || []).find((x) => x.id === id);
        return (
          <div
            key={id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '10px 12px',
              borderRadius: 8,
              background: '#1e293b',
              border: '1px solid #334155',
            }}
          >
            <span>{idx + 1}. {ch ? ch.label : id}</span>
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => moveUp(idx)}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid #475569',
                background: '#0f172a',
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              Move Up
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => submit({ kind: 'sequence_order', order })}
        style={{
          alignSelf: 'flex-start',
          padding: '10px 18px',
          borderRadius: 8,
          border: 0,
          background: '#4f46e5',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Submit Order
      </button>
    </div>
  );
}
`;
  }

  // Matching
  return `${header}

function Game({ item, submit }) {
  const c = item.content || {};
  const leftItems = (c.left || []);
  const rightItems = (c.right || []);
  const [activeLeft, setActiveLeft] = useState(null);
  const [pairs, setPairs] = useState({});

  const handleSubmit = () => {
    submit({ kind: 'matching_pairs', pairs: Object.entries(pairs).map(([left, right]) => ({ left, right })) });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#f8fafc' }}>
        {'Match Pairs'}
      </h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {leftItems.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setActiveLeft(l.id)}
              style={{
                padding: 10,
                borderRadius: 8,
                border: activeLeft === l.id ? '2px solid #818cf8' : '2px solid #334155',
                background: activeLeft === l.id ? '#312e81' : '#1e293b',
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rightItems.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                if (!activeLeft) return;
                setPairs((prev) => ({ ...prev, [activeLeft]: r.id }));
                setActiveLeft(null);
              }}
              style={{
                padding: 10,
                borderRadius: 8,
                border: '2px solid #334155',
                background: '#1e293b',
                color: '#f8fafc',
                cursor: 'pointer',
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={handleSubmit}
        style={{
          alignSelf: 'flex-start',
          padding: '10px 18px',
          borderRadius: 8,
          border: 0,
          background: '#4f46e5',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Submit Pairs
      </button>
    </div>
  );
}
`;
}

function generateCanvas2DTemplate(itemType: StudyItemType): string {
  const header = `// Web Framework: HTML5 Canvas 2D Game Engine
// Supported Study Item Type: ${itemType}
// ctx.canvas -> HTMLCanvasElement | ctx.g -> CanvasRenderingContext2D
// ctx.onFrame((dt, t) => ...) | ctx.onPointer((x, y) => ...) | ctx.onKey((key) => ...)`;

  if (itemType === 'multiple_choice' || itemType === 'multiple_select') {
    const isMulti = itemType === 'multiple_select';
    return `${header}

function renderGame(ctx) {
  const { item, canvas, g, submit, onFrame, onPointer, onKey } = ctx;
  const c = item.content || {};
  const options = c.options || [];
  const prompt = c.question || 'Canvas Target Game';

  let hovered = 0;
  const selected = new Set();

  onFrame((dt, t) => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#f8fafc';
    g.font = '700 16px system-ui, sans-serif';
    g.fillText(prompt.slice(0, 64), 18, 30);

    const count = Math.max(options.length, 1);
    const topOffset = 52;
    const reserveBottom = ${isMulti ? 52 : 16};
    const laneH = Math.min(54, Math.floor((h - topOffset - reserveBottom) / count));
    const pulseX = 48 + Math.sin(t * 2.5) * 6;

    options.forEach((opt, idx) => {
      const y = topOffset + idx * laneH;
      const isActive = idx === hovered || selected.has(opt.id);
      g.fillStyle = isActive ? '#312e81' : '#1e293b';
      g.strokeStyle = isActive ? '#818cf8' : '#334155';
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(18, y, w - 36, laneH - 8, 10);
      g.fill();
      g.stroke();

      g.fillStyle = '#a5b4fc';
      g.font = '600 12px monospace';
      g.fillText('#' + (idx + 1), 32, y + laneH / 2);

      g.fillStyle = '#f8fafc';
      g.font = '600 14px system-ui, sans-serif';
      g.fillText(String(opt.text || ''), 66, y + laneH / 2);
    });

    g.fillStyle = '#34d399';
    g.beginPath();
    g.arc(pulseX - 28, topOffset + hovered * laneH + (laneH - 8) / 2, 5, 0, Math.PI * 2);
    g.fill();

    ${
      isMulti
        ? `g.fillStyle = '#4f46e5';
    g.beginPath();
    g.roundRect(18, h - 42, 180, 32, 8);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '600 13px system-ui, sans-serif';
    g.fillText('Submit (' + selected.size + ')', 42, h - 22);`
        : ''
    }
  });

  const pickIndex = (idx) => {
    const opt = options[idx];
    if (!opt) return;
    ${
      isMulti
        ? `if (selected.has(opt.id)) selected.delete(opt.id);
    else selected.add(opt.id);`
        : `submit({ kind: 'single_choice', choiceId: opt.id });`
    }
  };

  onPointer((x, y) => {
    const h = canvas.clientHeight;
    ${
      isMulti
        ? `if (y >= h - 46 && x <= 210) {
      submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });
      return;
    }`
        : ''
    }
    const topOffset = 52;
    const reserveBottom = ${isMulti ? 52 : 16};
    const laneH = Math.min(54, Math.floor((h - topOffset - reserveBottom) / Math.max(options.length, 1)));
    const idx = Math.floor((y - topOffset) / laneH);
    if (idx >= 0 && idx < options.length) {
      hovered = idx;
      pickIndex(idx);
    }
  });

  onKey((key) => {
    if (options.length === 0) return;
    if (key === 'ArrowDown') hovered = (hovered + 1) % options.length;
    if (key === 'ArrowUp') hovered = (hovered - 1 + options.length) % options.length;
    if (key === 'Enter') {
      ${isMulti ? "submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });" : 'pickIndex(hovered);'}
    }
  });
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

function renderGame(ctx) {
  const { item, canvas, g, submit, onFrame, onPointer, onKey } = ctx;
  const c = item.content || {};
  let flipped = false;

  onFrame(() => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#1e293b';
    g.strokeStyle = '#6366f1';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(18, 18, w - 36, h - 84, 12);
    g.fill();
    g.stroke();

    g.fillStyle = '#f8fafc';
    g.font = '600 16px system-ui, sans-serif';
    const text = flipped ? (c.back || '') : (c.front || '') + ' (Click card to flip)';
    g.fillText(text.slice(0, 56), 34, 72);

    g.fillStyle = '#4f46e5';
    g.beginPath();
    g.roundRect(18, h - 50, 170, 34, 8);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '600 13px system-ui, sans-serif';
    g.fillText('Mark Reviewed', 46, h - 29);
  });

  onPointer((x, y) => {
    if (y >= canvas.clientHeight - 54 && x <= 200) {
      submit({ kind: 'flashcard', reviewed: true });
    } else {
      flipped = !flipped;
    }
  });

  onKey((key) => {
    if (key === ' ') flipped = !flipped;
    if (key === 'Enter') submit({ kind: 'flashcard', reviewed: true });
  });
}
`;
  }

  return `${header}
${STARTER_ANSWER_CONTROLS}
function renderGame(ctx){ctx.canvas.style.maxHeight='180px';mountStudyAnswerControls(ctx.item,ctx.container,ctx.submit);}
`;
}

function generateWebComponentTemplate(itemType: StudyItemType): string {
  const header = `// Web Framework: Web Components (Custom Elements + Shadow DOM)
// Supported Study Item Type: ${itemType}
// Define StudyGameElement extending HTMLElement; StudyVerse mounts <study-game>.`;

  if (itemType === 'multiple_choice' || itemType === 'multiple_select') {
    const isMulti = itemType === 'multiple_select';
    return `${header}

class StudyGameElement extends HTMLElement {
  connectedCallback() {
    const { item, submit } = this.ctx;
    const c = item.content || {};
    const shadow = this.attachShadow({ mode: 'open' });
    const selected = new Set();

    shadow.innerHTML = \`
      <style>
        .stage { display: flex; flex-direction: column; gap: 12px; font-family: system-ui, sans-serif; color: #f8fafc; }
        h3 { margin: 0; font-size: 18px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
        button.opt {
          padding: 14px; border-radius: 10px; border: 2px solid #334155;
          background: #1e293b; color: #f8fafc; font-weight: 600; cursor: pointer; text-align: left;
        }
        button.opt.active { border-color: #818cf8; background: #312e81; }
        button.submit {
          align-self: flex-start; padding: 10px 18px; border-radius: 8px;
          border: 0; background: #4f46e5; color: #fff; font-weight: 600; cursor: pointer;
        }
      </style>
      <div class="stage">
        <h3 id="prompt"></h3>
        <div class="grid" id="options"></div>
      </div>
    \`;

    shadow.getElementById('prompt').textContent = c.question || 'Study Question';
    const grid = shadow.getElementById('options');

    (c.options || []).forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.className = 'opt';
      btn.type = 'button';
      btn.textContent = (idx + 1) + '. ' + opt.text;
      btn.onclick = () => {
        ${
          isMulti
            ? `if (selected.has(opt.id)) {
          selected.delete(opt.id);
          btn.classList.remove('active');
        } else {
          selected.add(opt.id);
          btn.classList.add('active');
        }`
            : `submit({ kind: 'single_choice', choiceId: opt.id });`
        }
      };
      grid.appendChild(btn);
    });

    ${
      isMulti
        ? `const go = document.createElement('button');
    go.className = 'submit';
    go.type = 'button';
    go.textContent = 'Submit Selection';
    go.onclick = () => submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });
    shadow.querySelector('.stage').appendChild(go);`
        : ''
    }
  }
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

class StudyGameElement extends HTMLElement {
  connectedCallback() {
    const { item, submit } = this.ctx;
    const c = item.content || {};
    const shadow = this.attachShadow({ mode: 'open' });
    let flipped = false;

    shadow.innerHTML = \`
      <style>
        .stage { display: flex; flex-direction: column; gap: 12px; font-family: system-ui, sans-serif; color: #f8fafc; }
        button.card { padding: 24px; border-radius: 12px; border: 2px solid #4f46e5; background: #1e293b; color: #f8fafc; font-size: 16px; font-weight: 600; cursor: pointer; }
        button.done { align-self: flex-start; padding: 10px 18px; border-radius: 8px; border: 0; background: #4f46e5; color: #fff; font-weight: 600; cursor: pointer; }
      </style>
      <div class="stage">
        <button type="button" class="card" id="card"></button>
        <button type="button" class="done" id="done">Mark Reviewed</button>
      </div>
    \`;

    const card = shadow.getElementById('card');
    card.textContent = (c.front || '') + ' (Click to flip)';
    card.onclick = () => {
      flipped = !flipped;
      card.textContent = flipped ? (c.back || '') : (c.front || '');
    };
    shadow.getElementById('done').onclick = () => submit({ kind: 'flashcard', reviewed: true });
  }
}
`;
  }

  return `${header}
${STARTER_ANSWER_CONTROLS}
class StudyGameElement extends HTMLElement{connectedCallback(){const shadow=this.attachShadow({mode:'open'});mountStudyAnswerControls(this.ctx.item,shadow,this.ctx.submit);}}
`;
}

/* -------------------------------------------------------------------------- */
/* SANDBOXED IFRAME HTML BUILDER                                             */
/* -------------------------------------------------------------------------- */

function stripModuleExports(code: string): string {
  return code
    .replace(/^\s*export\s+default\s+/gm, '')
    .replace(/^\s*export\s+(?=(function|class|const|let|var)\b)/gm, '');
}

export function buildSandboxSrcDoc(
  framework: GameFrameworkId,
  sourceCode: string,
  publicItemPayload: unknown,
  token: string
): string {
  const serializedItem = JSON.stringify(publicItemPayload).replace(/<\/script>/gi, '<\\/script>');
  const serializedToken = JSON.stringify(token);
  const cleanedSource = stripModuleExports(sourceCode);

  let compiledUserCode = cleanedSource;
  if (framework === 'react') {
    compiledUserCode = transpileJsx(cleanedSource);
  }
  const safeUserCode = compiledUserCode.replace(/<\/script>/gi, '<\\/script>');

  const reactRuntimeScript =
    framework === 'react' ? `<script>${REACT_SANDBOX_IIFE}</script>` : '';

  const reactHelpers =
    framework === 'react'
      ? `
      var React = window.React;
      var ReactDOM = window.ReactDOM;
      var useState = React.useState;
      var useEffect = React.useEffect;
      var useMemo = React.useMemo;
      var useRef = React.useRef;
      var useCallback = React.useCallback;
      `
      : '';

  const canvasSetup =
    framework === 'canvas2d'
      ? `
      var __canvas = document.createElement('canvas');
      __canvas.style.cssText = 'width:100%;height:300px;display:block;border-radius:10px;cursor:pointer;';
      __canvas.tabIndex = 0;
      __container.appendChild(__canvas);
      var __dpr = window.devicePixelRatio || 1;
      var __resizeCanvas = function() {
        var rect = __canvas.getBoundingClientRect();
        var w = Math.max(320, rect.width || 560);
        var h = Math.max(240, rect.height || 300);
        __canvas.width = Math.round(w * __dpr);
        __canvas.height = Math.round(h * __dpr);
        var g2 = __canvas.getContext('2d');
        g2.setTransform(__dpr, 0, 0, __dpr, 0, 0);
      };
      __resizeCanvas();
      var __g = __canvas.getContext('2d');
      var __frameCb = null;
      var __pointerCb = null;
      var __keyCb = null;
      ctx.canvas = __canvas;
      ctx.g = __g;
      ctx.onFrame = function(fn) { __frameCb = fn; };
      ctx.onPointer = function(fn) { __pointerCb = fn; };
      ctx.onKey = function(fn) { __keyCb = fn; };
      __canvas.addEventListener('click', function(ev) {
        if (!__pointerCb) return;
        var rect = __canvas.getBoundingClientRect();
        __pointerCb(ev.clientX - rect.left, ev.clientY - rect.top);
      });
      window.addEventListener('keydown', function(ev) {
        if (__keyCb) __keyCb(ev.key);
      });
      var __lastTime = performance.now();
      var __loop = function(now) {
        var dt = Math.min(0.1, (now - __lastTime) / 1000);
        __lastTime = now;
        if (__frameCb) {
          try { __frameCb(dt, now / 1000); } catch (e) { __reportError(e); return; }
        }
        requestAnimationFrame(__loop);
      };
      requestAnimationFrame(__loop);
      `
      : '';

  const mountCode =
    framework === 'react'
      ? `
      var root = ReactDOM.createRoot(__container);
      if (typeof Game === 'function') {
        root.render(React.createElement(Game, { item: __item, submit: ctx.submit }));
      } else if (typeof renderGame === 'function') {
        renderGame(ctx);
      } else if (typeof module.exports === 'function') {
        root.render(React.createElement(module.exports, { item: __item, submit: ctx.submit }));
      } else {
        throw new Error('Define function Game({ item, submit }) or renderGame(ctx).');
      }
      `
      : framework === 'web_components'
      ? `
      if (typeof StudyGameElement === 'function') {
        var tag = 'study-game-' + Math.random().toString(36).slice(2, 7);
        customElements.define(tag, StudyGameElement);
        var el = document.createElement(tag);
        el.ctx = ctx;
        __container.appendChild(el);
      } else if (typeof renderGame === 'function') {
        renderGame(ctx);
      } else {
        throw new Error('Define class StudyGameElement extends HTMLElement or renderGame(ctx).');
      }
      `
      : `
      var fn = typeof renderGame === 'function'
        ? renderGame
        : (typeof module.exports === 'function' ? module.exports : module.exports.renderGame);
      if (typeof fn !== 'function') {
        throw new Error('Define a function named renderGame(ctx) in your module.');
      }
      fn(ctx);
      `;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  html, body { margin: 0; padding: 14px; background: #0f172a; color: #f8fafc; min-height: 100%; }
  button:focus-visible, input:focus-visible { outline: 2px solid #818cf8; outline-offset: 2px; }
</style>
${reactRuntimeScript}
</head>
<body>
<div id="game-root"></div>
<script>
(function() {
  var __submitted = false;
  var __token = ${serializedToken};
  var __item = ${serializedItem};
  var __container = document.getElementById('game-root');

  function __reportError(err) {
    var msg = err && err.message ? err.message : String(err);
    window.parent.postMessage({ type: 'STUDYVERSE_ERROR', token: __token, message: msg }, '*');
  }

  window.addEventListener('error', function(ev) {
    __reportError(ev.error || ev.message || 'Runtime error in custom module');
  });

  var ctx = {
    item: __item,
    container: __container,
    submit: function(answer) {
      if (__submitted) return;
      answer = (${LOCAL_GAME_RESPONSE_NORMALIZER})(__item, answer);
      __submitted = true;
      window.parent.postMessage({ type: 'STUDYVERSE_SUBMIT', token: __token, answer: answer }, '*');
    }
  };

  try {
    ${reactHelpers}
    ${canvasSetup}
    var module = { exports: {} };
    var exports = module.exports;
    ${safeUserCode}
    ${mountCode}
  } catch (err) {
    __reportError(err);
  }
})();
</script>
</body>
</html>`;
}
