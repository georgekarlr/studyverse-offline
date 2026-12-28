import { LOCAL_GAME_RESPONSE_NORMALIZER } from './localHtmlModuleSdk';
import type { GameFrameworkId, StudyItemType } from '../types/study';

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
    name: 'Vanilla JS with PlayCanvas',
    tagline: 'PlayCanvas scenes, accessible HTML and local packages',
    description:
      'Use renderGame(ctx) for PlayCanvas scenes and effects. Use HTML and CSS for controls, menus and study questions.',
    entrySignature: 'export function renderGame(ctx) { /* ctx.item, ctx.container, ctx.submit */ }',
  },
];

export function getFrameworkInfo(framework: GameFrameworkId): GameFrameworkInfo {
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  return GAME_FRAMEWORKS[0];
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
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  const itemType = resolveSingleType(supportedTypes);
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
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  const serializedItem = JSON.stringify(publicItemPayload).replace(/<\/script>/gi, '<\\/script>');
  const serializedToken = JSON.stringify(token);
  const cleanedSource = stripModuleExports(sourceCode);
  const safeUserCode = cleanedSource.replace(/<\/script>/gi, '<\\/script>');

  const mountCode = `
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
