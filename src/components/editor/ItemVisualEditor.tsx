import { StudyImageField } from './StudyImageField';
import React, { useRef } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { countPromptBlanks } from '../../engine/validator';
import type {
  CanonicalStudyItem,
  FillBlankItem,
  FlashcardItem,
  MatchingItem,
  MultipleChoiceItem,
  MultipleSelectItem,
  OrderingItem,
  ShortAnswerItem,
} from '../../types/study';

interface ItemVisualEditorProps {
  item: CanonicalStudyItem;
  onChange: (updated: CanonicalStudyItem) => void;
}

const inputCls =
  'holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100';
const labelCls = 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5';

export function ItemVisualEditor({ item, onChange }: ItemVisualEditorProps) {
  switch (item.item_type) {
    case 'flashcard':
      return <FlashcardEditor item={item} onChange={onChange} />;
    case 'multiple_choice':
      return <MultipleChoiceEditor item={item} onChange={onChange} />;
    case 'multiple_select':
      return <MultipleSelectEditor item={item} onChange={onChange} />;
    case 'short_answer':
      return <ShortAnswerEditor item={item} onChange={onChange} />;
    case 'fill_blank':
      return <FillBlankEditor item={item} onChange={onChange} />;
    case 'matching':
      return <MatchingEditor item={item} onChange={onChange} />;
    case 'ordering':
      return <OrderingEditor item={item} onChange={onChange} />;
  }
}

function ShortAnswerEditor({item,onChange}:{item:ShortAnswerItem;onChange:(item:ShortAnswerItem)=>void}) {
  return <div className="space-y-4">
    <label className={labelCls}>Question<textarea className={inputCls} rows={3} value={item.content.question} onChange={e=>onChange({...item,content:{...item.content,question:e.target.value}})}/></label>
    <label className={labelCls}>Correct answer<input className={inputCls} value={item.answer_key.evaluator.expected} onChange={e=>onChange({...item,answer_key:{...item.answer_key,evaluator:{...item.answer_key.evaluator,expected:e.target.value}}})}/></label>
    <label className={labelCls}>Accepted alternatives (one per line)<textarea className={inputCls} rows={3} value={(item.answer_key.accepted_answers??[]).join('\n')} onChange={e=>onChange({...item,answer_key:{...item.answer_key,accepted_answers:e.target.value.split('\n')}})}/></label>
    <label className={labelCls}>Explanation (optional)<textarea className={inputCls} rows={2} value={item.answer_key.explanation?.general??''} onChange={e=>onChange({...item,answer_key:{...item.answer_key,explanation:{general:e.target.value}}})}/></label>
    <p className="text-xs text-slate-500 dark:text-slate-400">Answers are checked as text, including numbers written as text. Correct answers stay out of the question.</p>
  </div>;
}

function FlashcardEditor({
  item,
  onChange,
}: {
  item: FlashcardItem;
  onChange: (next: FlashcardItem) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="fc-front" className={labelCls}>
          Front (Prompt)
        </label>
        <textarea
          id="fc-front"
          rows={3}
          value={item.content.front}
          onChange={(e) =>
            onChange({
              ...item,
              content: { ...item.content, front: e.target.value },
            })
          }
          placeholder="e.g., What is the capital of Japan?"
          className={inputCls}
        />
        <StudyImageField target={{ part: "question" }} value={item.content} label="flashcard front" />
      </div>

      <div>
        <label htmlFor="fc-back" className={labelCls}>
          Back (Answer)
        </label>
        <textarea
          id="fc-back"
          rows={3}
          value={item.content.back}
          onChange={(e) =>
            onChange({
              ...item,
              content: { ...item.content, back: e.target.value },
            })
          }
          placeholder="e.g., Tokyo"
          className={inputCls}
        />
        <StudyImageField target={{ part: "back" }} value={item.content.back_image} label="flashcard back" />
      </div>

      <div>
        <label htmlFor="fc-hint" className={labelCls}>
          Optional Hint
        </label>
        <input
          id="fc-hint"
          type="text"
          value={item.content.hint ?? ''}
          onChange={(e) =>
            onChange({
              ...item,
              content: { ...item.content, hint: e.target.value },
            })
          }
          placeholder="Optional clue shown on request"
          className={inputCls}
        />
      </div>
    </div>
  );
}

function MultipleChoiceEditor({
  item,
  onChange,
}: {
  item: MultipleChoiceItem;
  onChange: (next: MultipleChoiceItem) => void;
}) {
  const options = item.content.options;
  const correctId = item.answer_key.evaluator.correct_choice_id;

  const updateOptionText = (idx: number, text: string) => {
    const next = options.map((o, i) => (i === idx ? { ...o, text } : o));
    onChange({ ...item, content: { ...item.content, options: next } });
  };

  const addOption = () => {
    const nextId = `opt_${Date.now().toString(36).slice(-4)}`;
    onChange({
      ...item,
      content: { ...item.content, options: [...options, { id: nextId, text: '' }] },
    });
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    const removed = options[idx];
    const next = options.filter((_, i) => i !== idx);
    const nextCorrect = removed.id === correctId ? next[0].id : correctId;
    onChange({
      ...item,
      content: { ...item.content, options: next },
      answer_key: {
        ...item.answer_key,
        evaluator: { strategy: 'single_choice', correct_choice_id: nextCorrect },
      },
    });
  };

  const moveOption = (from: number, to: number) => {
    if (to < 0 || to >= options.length) return;
    const next = [...options];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onChange({ ...item, content: { ...item.content, options: next } });
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="mc-question" className={labelCls}>
          Question
        </label>
        <textarea
          id="mc-question"
          rows={2}
          value={item.content.question}
          onChange={(e) =>
            onChange({ ...item, content: { ...item.content, question: e.target.value } })
          }
          placeholder="Enter your question"
          className={inputCls}
        />
        <StudyImageField target={{ part: "question" }} value={item.content} label="question" />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={labelCls}>Options (select the single correct answer)</span>
          <button
            type="button"
            onClick={addOption}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Option</span>
          </button>
        </div>
        {options.map((opt, idx) => (
          <div key={opt.id} className="flex items-center gap-2">
            <input
              type="radio"
              name="mc-correct"
              aria-label={`Mark option ${idx + 1} as correct`}
              checked={correctId === opt.id}
              onChange={() =>
                onChange({
                  ...item,
                  answer_key: {
                    ...item.answer_key,
                    evaluator: { strategy: 'single_choice', correct_choice_id: opt.id },
                  },
                })
              }
              className="h-4 w-4 text-indigo-600 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={opt.text}
                aria-label={`Option ${idx + 1} text`}
                onChange={(e) => updateOptionText(idx, e.target.value)}
                placeholder={`Option ${idx + 1}`}
                className={inputCls}
              />
              <StudyImageField target={{ part: "options", id: opt.id }} value={opt} label={`option ${idx + 1}`} />
            </div>
            <button
              type="button"
              aria-label={`Move option ${idx + 1} up`}
              disabled={idx === 0}
              onClick={() => moveOption(idx, idx - 1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Move option ${idx + 1} down`}
              disabled={idx === options.length - 1}
              onClick={() => moveOption(idx, idx + 1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Remove option ${idx + 1}`}
              disabled={options.length <= 2}
              onClick={() => removeOption(idx)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 disabled:opacity-30"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div>
        <label htmlFor="mc-explanation" className={labelCls}>
          Explanation (shown after submission)
        </label>
        <input
          id="mc-explanation"
          type="text"
          value={item.answer_key.explanation?.general ?? ''}
          onChange={(e) =>
            onChange({
              ...item,
              answer_key: {
                ...item.answer_key,
                explanation: { general: e.target.value },
              },
            })
          }
          placeholder="Optional explanation for learners"
          className={inputCls}
        />
      </div>
    </div>
  );
}

function MultipleSelectEditor({
  item,
  onChange,
}: {
  item: MultipleSelectItem;
  onChange: (next: MultipleSelectItem) => void;
}) {
  const options = item.content.options;
  const correctIds = item.answer_key.evaluator.correct_choice_ids;
  const mode = item.answer_key.partial_credit_rules?.mode ?? 'proportional';

  const toggleCorrect = (id: string) => {
    const next = correctIds.includes(id)
      ? correctIds.filter((c) => c !== id)
      : [...correctIds, id];
    onChange({
      ...item,
      answer_key: {
        ...item.answer_key,
        evaluator: { strategy: 'multiple_select', correct_choice_ids: next },
      },
    });
  };

  const addOption = () => {
    const nextId = `opt_${Date.now().toString(36).slice(-4)}`;
    onChange({
      ...item,
      content: { ...item.content, options: [...options, { id: nextId, text: '' }] },
    });
  };

  const removeOption = (idx: number) => {
    if (options.length <= 2) return;
    const removed = options[idx];
    const next = options.filter((_, i) => i !== idx);
    const nextCorrect = correctIds.filter((id) => id !== removed.id);
    onChange({
      ...item,
      content: { ...item.content, options: next },
      answer_key: {
        ...item.answer_key,
        evaluator: {
          strategy: 'multiple_select',
          correct_choice_ids: nextCorrect.length > 0 ? nextCorrect : [next[0].id],
        },
      },
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="ms-question" className={labelCls}>
          Question
        </label>
        <textarea
          id="ms-question"
          rows={2}
          value={item.content.question}
          onChange={(e) =>
            onChange({ ...item, content: { ...item.content, question: e.target.value } })
          }
          placeholder="e.g., Select all prime numbers."
          className={inputCls}
        />
        <StudyImageField target={{ part: "question" }} value={item.content} label="question" />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={labelCls}>Options (check all correct answers)</span>
          <button
            type="button"
            onClick={addOption}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Option</span>
          </button>
        </div>

        {options.map((opt, idx) => (
          <div key={opt.id} className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`Mark option ${idx + 1} as correct`}
              checked={correctIds.includes(opt.id)}
              onChange={() => toggleCorrect(opt.id)}
              className="h-4 w-4 rounded text-indigo-600 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={opt.text}
                aria-label={`Option ${idx + 1} text`}
                onChange={(e) => {
                  const next = options.map((o, i) =>
                    i === idx ? { ...o, text: e.target.value } : o
                  );
                  onChange({ ...item, content: { ...item.content, options: next } });
                }}
                placeholder={`Option ${idx + 1}`}
                className={inputCls}
              />
              <StudyImageField target={{ part: "options", id: opt.id }} value={opt} label={`option ${idx + 1}`} />
            </div>
            <button
              type="button"
              aria-label={`Remove option ${idx + 1}`}
              disabled={options.length <= 2}
              onClick={() => removeOption(idx)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 disabled:opacity-30"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>

      <div>
        <label htmlFor="ms-partial" className={labelCls}>
          Partial Credit Rule
        </label>
        <select
          id="ms-partial"
          value={mode}
          onChange={(e) =>
            onChange({
              ...item,
              answer_key: {
                ...item.answer_key,
                partial_credit_rules: {
                  mode: e.target.value as 'proportional' | 'exact_only',
                },
              },
            })
          }
          className={inputCls}
        >
          <option value="proportional">
            Proportional — clamp((correct - wrong) / total correct, 0, 1)
          </option>
          <option value="exact_only">Exact Match Only — 100% or 0%</option>
        </select>
      </div>
    </div>
  );
}

function FillBlankEditor({
  item,
  onChange,
}: {
  item: FillBlankItem;
  onChange: (next: FillBlankItem) => void;
}) {
  const promptRef = useRef<HTMLTextAreaElement>(null);

  const syncBlanksFromPrompt = (prompt: string) => {
    const count = Math.max(1, countPromptBlanks(prompt));
    const blanks = Array.from({ length: count }, (_, i) => ({
      id: item.content.blanks[i]?.id ?? `blank_${i + 1}`,
      placeholder: item.content.blanks[i]?.placeholder ?? 'Answer',
    }));

    const existingMulti = item.answer_key.blanks_answers ?? [];
    const nextMulti =
      count > 1
        ? blanks.map((b, i) => ({
            blank_id: b.id,
            expected:
              existingMulti[i]?.expected ??
              (i === 0 ? item.answer_key.evaluator.expected : ''),
            accepted_answers:
              existingMulti[i]?.accepted_answers ??
              (i === 0 ? item.answer_key.accepted_answers : []),
          }))
        : undefined;

    onChange({
      ...item,
      content: { ...item.content, prompt, blanks },
      answer_key: {
        ...item.answer_key,
        blanks_answers: nextMulti,
      },
    });
  };

  const insertBlankMarker = () => {
    const el = promptRef.current;
    const current = item.content.prompt;
    if (!el) {
      syncBlanksFromPrompt(`${current} {{blank}}`);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const nextPrompt = `${current.slice(0, start)}{{blank}}${current.slice(end)}`;
    syncBlanksFromPrompt(nextPrompt);
  };

  const blankCount = item.content.blanks.length;
  const acceptedText = (item.answer_key.accepted_answers ?? []).join(', ');

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="fb-prompt" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Prompt (use {'{{blank}}'} where inputs appear)
          </label>
          <button
            type="button"
            onClick={insertBlankMarker}
            className="rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100"
          >
            + Insert {'{{blank}}'}
          </button>
        </div>
        <textarea
          ref={promptRef}
          id="fb-prompt"
          rows={3}
          value={item.content.prompt}
          onChange={(e) => syncBlanksFromPrompt(e.target.value)}
          className={inputCls}
        />
      </div>

      {blankCount === 1 ? (
        <>
          <div>
            <label htmlFor="fb-expected" className={labelCls}>
              Expected Answer
            </label>
            <input
              id="fb-expected"
              type="text"
              value={item.answer_key.evaluator.expected}
              onChange={(e) =>
                onChange({
                  ...item,
                  answer_key: {
                    ...item.answer_key,
                    evaluator: { ...item.answer_key.evaluator, expected: e.target.value },
                  },
                })
              }
              placeholder="e.g., carbon dioxide"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="fb-aliases" className={labelCls}>
              Accepted Alternatives (comma-separated)
            </label>
            <input
              id="fb-aliases"
              type="text"
              value={acceptedText}
              onChange={(e) =>
                onChange({
                  ...item,
                  answer_key: {
                    ...item.answer_key,
                    accepted_answers: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
              placeholder="e.g., CO2, CO₂"
              className={inputCls}
            />
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Multi-Blank Answers ({blankCount} blanks)
          </div>
          {item.content.blanks.map((blank, idx) => {
            const cfg = (item.answer_key.blanks_answers ?? [])[idx] ?? {
              blank_id: blank.id,
              expected: '',
              accepted_answers: [],
            };
            return (
              <div
                key={blank.id}
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2"
              >
                <div className="text-xs font-semibold text-indigo-500">Blank {idx + 1}</div>
                <input
                  type="text"
                  value={cfg.expected}
                  placeholder={`Expected answer for blank ${idx + 1}`}
                  onChange={(e) => {
                    const nextArr = [...(item.answer_key.blanks_answers ?? [])];
                    nextArr[idx] = { ...cfg, blank_id: blank.id, expected: e.target.value };
                    onChange({
                      ...item,
                      answer_key: {
                        ...item.answer_key,
                        evaluator: {
                          ...item.answer_key.evaluator,
                          expected: nextArr[0]?.expected ?? '',
                        },
                        blanks_answers: nextArr,
                      },
                    });
                  }}
                  className={inputCls}
                />
              </div>
            );
          })}
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          checked={Boolean(item.answer_key.evaluator.case_sensitive)}
          onChange={(e) =>
            onChange({
              ...item,
              answer_key: {
                ...item.answer_key,
                evaluator: {
                  ...item.answer_key.evaluator,
                  case_sensitive: e.target.checked,
                },
              },
            })
          }
          className="h-4 w-4 rounded text-indigo-600"
        />
        <span>Case-sensitive matching</span>
      </label>
    </div>
  );
}

function MatchingEditor({
  item,
  onChange,
}: {
  item: MatchingItem;
  onChange: (next: MatchingItem) => void;
}) {
  const pairs = item.answer_key.evaluator.correct_pairs;
  const leftMap = new Map(item.content.left.map((l) => [l.id, l]));
  const rightMap = new Map(item.content.right.map((r) => [r.id, r]));

  const updateRow = (idx: number, side: 'left' | 'right', label: string) => {
    const pair = pairs[idx];
    if (side === 'left') {
      const nextLeft = item.content.left.map((l) =>
        l.id === pair.left ? { ...l, label } : l
      );
      onChange({ ...item, content: { ...item.content, left: nextLeft } });
    } else {
      const nextRight = item.content.right.map((r) =>
        r.id === pair.right ? { ...r, label } : r
      );
      onChange({ ...item, content: { ...item.content, right: nextRight } });
    }
  };

  const addPair = () => {
    const uid = Date.now().toString(36).slice(-4);
    const lId = `left_${uid}`;
    const rId = `right_${uid}`;
    onChange({
      ...item,
      content: {
        ...item.content,
        left: [...item.content.left, { id: lId, label: '' }],
        right: [...item.content.right, { id: rId, label: '' }],
      },
      answer_key: {
        ...item.answer_key,
        evaluator: {
          strategy: 'matching_pairs',
          correct_pairs: [...pairs, { left: lId, right: rId }],
        },
      },
    });
  };

  const removePair = (idx: number) => {
    if (pairs.length <= 2) return;
    const target = pairs[idx];
    onChange({
      ...item,
      content: {
        ...item.content,
        left: item.content.left.filter((l) => l.id !== target.left),
        right: item.content.right.filter((r) => r.id !== target.right),
      },
      answer_key: {
        ...item.answer_key,
        evaluator: {
          strategy: 'matching_pairs',
          correct_pairs: pairs.filter((_, i) => i !== idx),
        },
      },
    });
  };

  return (
    <div className="space-y-3">
      <StudyImageField target={{ part: 'question' }} value={item.content} label="matching question" />
      <div className="flex items-center justify-between">
        <span className={labelCls}>Correct Matching Pairs (right column shuffles for learners)</span>
        <button
          type="button"
          onClick={addPair}
          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Pair</span>
        </button>
      </div>

      {pairs.map((pair, idx) => (
        <div key={`${pair.left}_${pair.right}`} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={leftMap.get(pair.left)?.label ?? ''}
              aria-label={`Pair ${idx + 1} left`}
              onChange={(e) => updateRow(idx, 'left', e.target.value)}
              placeholder="Left prompt"
              className={inputCls}
            />
            <StudyImageField target={{ part: "left", id: pair.left }} value={leftMap.get(pair.left)} label={`left of pair ${idx + 1}`} />
          </div>
          <span className="text-slate-400 text-xs shrink-0">→</span>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={rightMap.get(pair.right)?.label ?? ''}
              aria-label={`Pair ${idx + 1} right`}
              onChange={(e) => updateRow(idx, 'right', e.target.value)}
              placeholder="Right match"
              className={inputCls}
            />
            <StudyImageField target={{ part: "right", id: pair.right }} value={rightMap.get(pair.right)} label={`right of pair ${idx + 1}`} />
          </div>
          <button
            type="button"
            aria-label={`Remove pair ${idx + 1}`}
            disabled={pairs.length <= 2}
            onClick={() => removePair(idx)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 disabled:opacity-30 shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}

function OrderingEditor({
  item,
  onChange,
}: {
  item: OrderingItem;
  onChange: (next: OrderingItem) => void;
}) {
  // Arrange in correct_order for intuitive editing
  const choiceMap = new Map(item.content.choices.map((c) => [c.id, c]));
  const orderedChoices = item.answer_key.evaluator.correct_order
    .map((id) => choiceMap.get(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const moveCorrectOrder = (from: number, to: number) => {
    if (to < 0 || to >= orderedChoices.length) return;
    const nextOrder = [...item.answer_key.evaluator.correct_order];
    const [moved] = nextOrder.splice(from, 1);
    nextOrder.splice(to, 0, moved);
    onChange({
      ...item,
      answer_key: {
        ...item.answer_key,
        evaluator: { strategy: 'sequence_order', correct_order: nextOrder },
      },
    });
  };

  const addChoice = () => {
    const id = `step_${Date.now().toString(36).slice(-4)}`;
    onChange({
      ...item,
      content: {
        ...item.content,
        choices: [...item.content.choices, { id, label: '' }],
      },
      answer_key: {
        ...item.answer_key,
        evaluator: {
          strategy: 'sequence_order',
          correct_order: [...item.answer_key.evaluator.correct_order, id],
        },
      },
    });
  };

  const removeChoice = (id: string) => {
    if (item.content.choices.length <= 2) return;
    onChange({
      ...item,
      content: {
        ...item.content,
        choices: item.content.choices.filter((c) => c.id !== id),
      },
      answer_key: {
        ...item.answer_key,
        evaluator: {
          strategy: 'sequence_order',
          correct_order: item.answer_key.evaluator.correct_order.filter((x) => x !== id),
        },
      },
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="ord-prompt" className={labelCls}>
          Ordering Prompt
        </label>
        <input
          id="ord-prompt"
          type="text"
          value={item.content.prompt}
          onChange={(e) =>
            onChange({ ...item, content: { ...item.content, prompt: e.target.value } })
          }
          placeholder="e.g., Order these planets from nearest to farthest from the Sun."
          className={inputCls}
        />
        <StudyImageField target={{ part: "question" }} value={item.content} label="ordering prompt" />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={labelCls}>Arrange in Correct Sequence (Top = 1st)</span>
          <button
            type="button"
            onClick={addChoice}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Step</span>
          </button>
        </div>

        {orderedChoices.map((choice, idx) => (
          <div key={choice.id} className="flex items-center gap-2">
            <span className="font-mono text-xs text-slate-400 w-5 text-right tabular-nums">
              {idx + 1}.
            </span>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={choice.label}
                aria-label={`Sequence step ${idx + 1}`}
                onChange={(e) => {
                  const nextChoices = item.content.choices.map((c) =>
                    c.id === choice.id ? { ...c, label: e.target.value } : c
                  );
                  onChange({ ...item, content: { ...item.content, choices: nextChoices } });
                }}
                placeholder={`Step ${idx + 1}`}
                className={inputCls}
              />
              <StudyImageField target={{ part: "choices", id: choice.id }} value={choice} label={`step ${idx + 1}`} />
            </div>
            <button
              type="button"
              aria-label={`Move step ${idx + 1} up`}
              disabled={idx === 0}
              onClick={() => moveCorrectOrder(idx, idx - 1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Move step ${idx + 1} down`}
              disabled={idx === orderedChoices.length - 1}
              onClick={() => moveCorrectOrder(idx, idx + 1)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Remove step ${idx + 1}`}
              disabled={orderedChoices.length <= 2}
              onClick={() => removeChoice(choice.id)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 disabled:opacity-30"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
