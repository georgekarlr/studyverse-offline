export function el(tag, style = '', text = '') {
  const node = document.createElement(tag);
  if (style) node.className = style;
  if (text) node.textContent = text;
  return node;
}
export function button(text, action, style = '') {
  const b = el('button', style, text);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}
export function studyForm(item, send) {
  const c = item.content,
    type = item.item_type;
  const panel = el('div', 'question');
  const title = el(
    'h2',
    '',
    c.question ||
      c.prompt ||
      c.front ||
      (type === 'matching' ? 'Match each pair' : 'Choose your answer'),
  );
  panel.append(title);
  if (c.hint) {
    const hint = el('details');
    hint.append(el('summary', '', 'Show hint'), el('p', '', c.hint));
    panel.append(hint);
  }
  const fields = el('div', 'fields'),
    error = el('p', 'error');
  error.setAttribute('role', 'alert');
  let encode;
  const submit = button(
    type === 'flashcard' ? 'Reviewed' : 'Submit answer',
    () => {
      const result = encode();
      if (!result) {
        error.textContent = 'Complete every part before submitting.';
        return;
      }
      error.textContent = '';
      send(result);
    },
    'primary',
  );
  if (type === 'flashcard') {
    submit.disabled = true;
    const reveal = button('Reveal', () => {
      fields.replaceChildren(el('p', 'back', c.back));
      submit.disabled = false;
      submit.focus();
    });
    fields.append(reveal);
    encode = () => ({ kind: 'flashcard', reviewed: true });
  } else if (type === 'multiple_choice' || type === 'multiple_select') {
    const many = type === 'multiple_select';
    const inputs = c.options.map((option) => {
      const row = el('label', 'option'),
        input = el('input');
      input.type = many ? 'checkbox' : 'radio';
      input.name = 'br-choice';
      input.value = option.id;
      row.append(input, el('span', '', option.text));
      fields.append(row);
      return input;
    });
    encode = () => {
      const ids = inputs.filter((i) => i.checked).map((i) => i.value);
      if (!ids.length) return null;
      return many
        ? { kind: 'multiple_select', choiceIds: ids }
        : { kind: 'single_choice', choiceId: ids[0] };
    };
  } else if (type === 'ordering') {
    const order = c.choices.slice();
    function list(focus = -1) {
      fields.replaceChildren();
      order.forEach((choice, i) => {
        const row = el('div', 'order'),
          move = (delta) => {
            const j = i + delta;
            if (j < 0 || j >= order.length) return;
            order.splice(j, 0, ...order.splice(i, 1));
            list(j);
          };
        const up = button('↑', () => move(-1)),
          down = button('↓', () => move(1));
        up.disabled = i === 0;
        down.disabled = i === order.length - 1;
        up.setAttribute('aria-label', 'Move ' + choice.label + ' up');
        down.setAttribute('aria-label', 'Move ' + choice.label + ' down');
        row.append(el('span', '', i + 1 + '. ' + choice.label), up, down);
        fields.append(row);
        if (focus === i) {
          row.tabIndex = -1;
          row.focus();
        }
      });
    }
    list();
    encode = () => ({ kind: 'sequence_order', order: order.map((v) => v.id) });
  } else if (type === 'matching') {
    const menus = c.left.map((entry) => {
      const row = el('label', 'match'),
        select = el('select');
      select.append(new Option('Select partner', ''));
      for (const v of c.right) select.append(new Option(v.label, v.id));
      row.append(el('span', '', entry.label), select);
      fields.append(row);
      return select;
    });
    for (const select of menus)
      select.onchange = () => {
        const used = new Set(menus.map((v) => v.value));
        for (const s of menus)
          for (const option of s.options)
            option.disabled = !!option.value && s.value !== option.value && used.has(option.value);
      };
    encode = () =>
      menus.every((s) => s.value)
        ? {
            kind: 'matching_pairs',
            pairs: menus.map((s, i) => ({ left: c.left[i].id, right: s.value })),
          }
        : null;
  } else {
    const inputs = (type === 'fill_blank' ? c.blanks : [c]).map((blank, i) => {
      const row = el('label', 'entry', type === 'fill_blank' ? 'Blank ' + (i + 1) : 'Your answer'),
        input = el('input');
      input.maxLength = 10000;
      input.placeholder = blank.placeholder || 'Type your answer';
      row.append(input);
      fields.append(row);
      return input;
    });
    encode = () =>
      inputs.every((e) => e.value.trim())
        ? { kind: 'exact_text', answers: inputs.map((e) => e.value) }
        : null;
  }
  panel.append(fields, error, submit);
  return panel;
}
