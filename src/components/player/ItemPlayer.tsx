import { LocalStudyImage, PictureReview } from './LocalStudyImage';
import type { StudyRepository } from '../../persistence/repository';
import type { StudyIllustration } from '../../types/study';
import { visualLabel } from '../../engine/studyImages';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  HelpCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { evaluateStudyItem } from '../../engine/evaluator';
import { projectAnswerFeedback } from '../../engine/studySessionHelpers';
import { deterministicShuffle } from '../../engine/gameRegistry';
import type {
  AnswerCheckMode,
  CanonicalStudyItem,
  EvaluationResult,
  FillBlankItem,
  FlashcardItem,
  LearnerAnswer,
  MatchingItem,
  MultipleChoiceItem,
  MultipleSelectItem,
  OrderingItem,
  ShortAnswerItem,
} from '../../types/study';

type Source = { repo: StudyRepository; setId: string };
const ImageSource = React.createContext<Source | undefined>(undefined);

function PartImage({ part, inline = true }: { part?: StudyIllustration; inline?: boolean }) {
  const source = React.useContext(ImageSource);
  if (!part?.image_asset_id || !source) return null;
  return <LocalStudyImage {...source} content={part} compact={inline} inline={inline} />;
}

interface ItemPlayerProps {
  imageSource?: Source;
  item: CanonicalStudyItem;
  itemKey: string;
  mode?: 'practice' | 'preview';
  checkMode?: AnswerCheckMode;
  showCorrectAnswer?: boolean;
  initialAnswer?: LearnerAnswer;
  savedResult?: EvaluationResult | null;
  hideSubmitButton?: boolean;
  onAnswerChange?: (answer: LearnerAnswer) => void;
  onEvaluated?: (result: EvaluationResult, answer: LearnerAnswer) => void;
  onRetryReset?: () => void;
}

export function ItemPlayer({
  imageSource,
  item,
  itemKey,
  mode = 'practice',
  checkMode = 'after_answering',
  showCorrectAnswer = true,
  initialAnswer,
  savedResult = null,
  hideSubmitButton = false,
  onAnswerChange,
  onEvaluated,
}: ItemPlayerProps) {
  const [showHint, setShowHint] = useState(false);
  const [result, setResult] = useState<EvaluationResult | null>(savedResult);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setShowHint(false);
    setResult(savedResult ?? null);
    setValidationError(null);
  }, [itemKey, item.item_type, savedResult]);

  const handleEvaluate = (answer: LearnerAnswer) => {
    onAnswerChange?.(answer);
    const res = evaluateStudyItem(item, answer);
    if (!res.valid) {
      setValidationError(res.feedback);
      return;
    }
    setValidationError(null);
    if (checkMode === 'review_at_end') {
      onEvaluated?.(res, answer);
      return;
    }
    setResult(res);
    onEvaluated?.(res, answer);
  };

  const lockedResult = checkMode === 'after_answering' && result ? projectAnswerFeedback(result,showCorrectAnswer) : null;
  // All graded Study Standard inputs already record changes as the learner answers.
  // Review-at-end uses those responses directly when the session finishes.
  const hideGradedSubmit = hideSubmitButton || checkMode === 'review_at_end';

  const hintText = 'hint' in item.content ? item.content.hint : undefined;

  return (
    <ImageSource.Provider value={imageSource}>
    <div className="study-item-content w-full min-w-0 max-w-full space-y-5 [overflow-wrap:anywhere]">
      {item.item_type !== 'flashcard' && <PartImage part={item.content} inline={false} />}
      {imageSource && item.item_type !== 'flashcard' &&
        <PictureReview key={itemKey} {...imageSource} item={item} choicesOnly />}
      {hintText && hintText.trim().length > 0 && (
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showHint ? 'Hide Hint' : 'Reveal Hint'}</span>
          </button>
        </div>
      )}

      {showHint && hintText && (
        <div className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 px-4 py-3 text-sm text-indigo-900 dark:text-indigo-200">
          <span className="font-semibold">Hint: </span>
          {hintText}
        </div>
      )}

      {item.item_type === 'flashcard' && (
        <FlashcardPlayer
          key={itemKey}
          item={item}
          submitted={lockedResult !== null}
          initialReviewed={
            initialAnswer?.kind === 'flashcard' ? initialAnswer.reviewed : false
          }
          checkMode={checkMode}
          onAnswerChange={onAnswerChange}
          onSubmit={handleEvaluate}
        />
      )}

      {item.item_type === 'multiple_choice' && (
        <MultipleChoicePlayer
          key={itemKey}
          item={item}
          itemKey={itemKey}
          result={lockedResult}
          revealAnswer={showCorrectAnswer}
          initialSelected={
            initialAnswer?.kind === 'single_choice' ? initialAnswer.choiceId : ''
          }
          hideSubmitButton={hideGradedSubmit}
          onAnswerChange={onAnswerChange}
          onSubmit={handleEvaluate}
        />
      )}

      {item.item_type === 'multiple_select' && (
        <MultipleSelectPlayer
          key={itemKey}
          item={item}
          result={lockedResult}
          revealAnswer={showCorrectAnswer}
          initialSelectedIds={
            initialAnswer?.kind === 'multiple_select' ? initialAnswer.choiceIds : []
          }
          hideSubmitButton={hideGradedSubmit}
          onAnswerChange={onAnswerChange}
          onSubmit={handleEvaluate}
        />
      )}

      {item.item_type === 'short_answer' && (
        <ShortAnswerPlayer key={itemKey} item={item} result={lockedResult}
          initialValue={initialAnswer?.kind==='exact_text'?initialAnswer.answers[0]:undefined}
          hideSubmitButton={hideGradedSubmit} onAnswerChange={onAnswerChange} onSubmit={handleEvaluate}/>
      )}

      {item.item_type === 'fill_blank' && (
        <FillBlankPlayer
          key={itemKey}
          item={item}
          result={lockedResult}
          initialAnswers={
            initialAnswer?.kind === 'exact_text' ? initialAnswer.answers : undefined
          }
          hideSubmitButton={hideGradedSubmit}
          onAnswerChange={onAnswerChange}
          onSubmit={handleEvaluate}
        />
      )}

      {item.item_type === 'matching' && (
        <MatchingPlayer
          key={itemKey}
          item={item}
          result={lockedResult}
          initialPairs={
            initialAnswer?.kind === 'matching_pairs' ? initialAnswer.pairs : undefined
          }
          hideSubmitButton={hideGradedSubmit}
          onAnswerChange={onAnswerChange}
          onSubmit={handleEvaluate}
        />
      )}

      {item.item_type === 'ordering' && (
        <OrderingPlayer
          key={itemKey}
          item={item}
          result={lockedResult}
          revealAnswer={showCorrectAnswer}
          initialOrder={
            initialAnswer?.kind === 'sequence_order' ? initialAnswer.order : undefined
          }
          hideSubmitButton={hideGradedSubmit}
          onAnswerChange={onAnswerChange}
          onSubmit={handleEvaluate}
        />
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          {validationError}
        </div>
      )}


      {lockedResult && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-4 ${
            lockedResult.isCompletionOnly
              ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-950 dark:text-indigo-100'
              : lockedResult.isCorrect
              ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100'
              : lockedResult.score > 0
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100'
              : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100'
          }`}
        >
          <div className="flex items-start gap-3">
            {lockedResult.isCorrect ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" aria-hidden="true" />
            ) : (
              <XCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1.5 text-sm">
              <div className="font-semibold flex items-center gap-2">
                <span>
                  {lockedResult.isCompletionOnly
                    ? 'Reviewed'
                    : lockedResult.isCorrect
                    ? 'Correct'
                    : lockedResult.score > 0
                    ? `Partial Credit (${Math.round(lockedResult.score * 100)}%)`
                    : 'Incorrect'}
                </span>
              </div>
              <p>{lockedResult.feedback}</p>
              {showCorrectAnswer && !lockedResult.isCompletionOnly && (
                <p className="text-xs opacity-90">
                  <span className="font-semibold">Expected answer: </span>
                  {lockedResult.correctAnswerDisplay}
                </p>
              )}
              {showCorrectAnswer && lockedResult.explanation && (
                <p className="pt-1 text-xs opacity-90 border-t border-current/15">
                  <span className="font-semibold">Explanation: </span>
                  {lockedResult.explanation}
                </p>
              )}
            </div>
          </div>
          {mode === 'preview' && (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setValidationError(null);
              }}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Preview</span>
            </button>
          )}
        </div>
      )}
    </div>
    </ImageSource.Provider>
  );
}

function FlashcardPlayer({
  item,
  submitted,
  initialReviewed = false,
  checkMode = 'after_answering',
  onAnswerChange,
  onSubmit,
}: {
  item: FlashcardItem;
  submitted: boolean;
  initialReviewed?: boolean;
  checkMode?: AnswerCheckMode;
  onAnswerChange?: (a: LearnerAnswer) => void;
  onSubmit: (a: LearnerAnswer) => void;
}) {
  const [flipped, setFlipped] = useState(initialReviewed);
  const face = flipped ? item.content.back_image : item.content;
  const [reviewed, setReviewed] = useState(initialReviewed);

  return (
    <div className="study-flashcard-layout space-y-4">
      <div className="study-flashcard-face holo-card-interactive relative flex min-h-[190px] w-full flex-col justify-between gap-3 rounded-2xl p-5">
        <button type="button" onClick={() => setFlipped(f => !f)} aria-pressed={flipped}
          aria-label={flipped ? 'Show flashcard front' : 'Reveal flashcard answer'}
          className="absolute inset-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-sky-500" />
        <div className="pointer-events-none flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <span>{flipped ? 'Back (Answer)' : 'Front (Prompt)'}</span>
          <span>Click or press Enter to flip</span>
        </div>
        <div aria-live="polite" className="study-flashcard-prompt pointer-events-none text-center text-lg font-semibold text-slate-900 dark:text-slate-100 sm:text-xl">
          {face?.image_asset_id && <div className="pointer-events-auto relative mx-auto w-fit max-w-full">
            <PartImage part={face} inline={false} />
          </div>}
          {(flipped ? item.content.back : item.content.front) || (!face?.image_asset_id && 'Add text or an image')}
        </div>
        <div className="pointer-events-none text-center text-xs font-medium text-indigo-600 dark:text-sky-300">
          {flipped ? 'Tap card to see the front' : 'Tap card to reveal answer'}
        </div>
      </div>

      <div className="study-flashcard-actions flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setFlipped(true)}
          className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          <span>Reveal Answer</span>
        </button>

        {!submitted && (
          <button
            type="button"
            onClick={() => {
              setFlipped(true);
              setReviewed(true);
              const ans: LearnerAnswer = { kind: 'flashcard', reviewed: true };
              onAnswerChange?.(ans);
              onSubmit(ans);
            }}
            className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <span>
              {checkMode === 'review_at_end' && reviewed
                ? 'Marked as Reviewed'
                : 'Mark as Reviewed'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

function MultipleChoicePlayer({
  item,
  itemKey,
  result,
  revealAnswer,
  initialSelected = '',
  hideSubmitButton = false,
  onAnswerChange,
  onSubmit,
}: {
  item: MultipleChoiceItem;
  itemKey: string;
  result: EvaluationResult | null;
  revealAnswer: boolean;
  initialSelected?: string;
  hideSubmitButton?: boolean;
  onAnswerChange?: (a: LearnerAnswer) => void;
  onSubmit: (a: LearnerAnswer) => void;
}) {
  const [selected, setSelected] = useState<string>(initialSelected);
  const correctId = item.answer_key.evaluator.correct_choice_id;

  return (
    <div className="study-choice-player space-y-4">
      <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
        {item.content.question || (item.content.image_asset_id ? 'Choose your answer' : 'Untitled question')}
      </h3>
      <fieldset className="study-choice-options space-y-2.5" disabled={result !== null}>
        <legend className="sr-only">Answer choices</legend>
        {item.content.options.map((opt) => {
          const isSelected = selected === opt.id;
          const isCorrectChoice = opt.id === correctId;
          let borderClass = 'border-slate-200/80 dark:border-slate-700/60 hover:border-sky-400/70';
          if (result && revealAnswer) {
            if (isCorrectChoice) {
              borderClass = 'border-emerald-500 bg-emerald-500/10';
            } else if (isSelected && !isCorrectChoice) {
              borderClass = 'border-rose-500 bg-rose-500/10';
            }
          } else if (isSelected) {
            borderClass = 'border-sky-400 bg-indigo-500/10 dark:bg-sky-500/10';
          }

          return (
            <label
              key={opt.id}
              className={`holo-card-subtle flex items-center gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${borderClass}`}
            >
              <input
                type="radio"
                name={`mc-choice-${itemKey}`}
                value={opt.id}
                checked={isSelected}
                onChange={() => {
                  setSelected(opt.id);
                  onAnswerChange?.({ kind: 'single_choice', choiceId: opt.id });
                }}
                className="h-4 w-4 accent-indigo-600"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                <PartImage part={opt} />{visualLabel(opt, item.content.options)}
              </span>
            </label>
          );
        })}
      </fieldset>
      {!result && !hideSubmitButton && (
        <button
          type="button"
          onClick={() => onSubmit({ kind: 'single_choice', choiceId: selected })}
          className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          Submit Answer
        </button>
      )}
    </div>
  );
}

function MultipleSelectPlayer({
  item,
  result,
  revealAnswer,
  initialSelectedIds = [],
  hideSubmitButton = false,
  onAnswerChange,
  onSubmit,
}: {
  item: MultipleSelectItem;
  result: EvaluationResult | null;
  revealAnswer: boolean;
  initialSelectedIds?: string[];
  hideSubmitButton?: boolean;
  onAnswerChange?: (a: LearnerAnswer) => void;
  onSubmit: (a: LearnerAnswer) => void;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds);
  const correctSet = new Set(item.answer_key.evaluator.correct_choice_ids);

  const toggle = (id: string) => {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id];
    setSelectedIds(next);
    onAnswerChange?.({ kind: 'multiple_select', choiceIds: next });
  };

  return (
    <div className="study-choice-player space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {item.content.question || (item.content.image_asset_id ? 'Choose your answer' : 'Untitled question')}
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Select all matching options.
        </p>
      </div>
      <fieldset className="study-choice-options space-y-2.5" disabled={result !== null}>
        <legend className="sr-only">Multiple select options</legend>
        {item.content.options.map((opt) => {
          const checked = selectedIds.includes(opt.id);
          const isExpected = correctSet.has(opt.id);
          let borderClass = 'border-slate-200/80 dark:border-slate-700/60 hover:border-sky-400/70';
          let statusLabel: string | null = null;

          if (result && revealAnswer) {
            if (isExpected && checked) {
              borderClass = 'border-emerald-500 bg-emerald-500/10';
              statusLabel = 'Correct';
            } else if (isExpected && !checked) {
              borderClass = 'border-amber-500 bg-amber-500/10';
              statusLabel = 'Missed';
            } else if (!isExpected && checked) {
              borderClass = 'border-rose-500 bg-rose-500/10';
              statusLabel = 'Incorrect';
            }
          } else if (checked) {
            borderClass = 'border-sky-400 bg-indigo-500/10 dark:bg-sky-500/10';
          }

          return (
            <label
              key={opt.id}
              className={`holo-card-subtle flex items-center justify-between gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${borderClass}`}
            >
              <span className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(opt.id)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  <PartImage part={opt} />{visualLabel(opt, item.content.options)}
                </span>
              </span>
              {statusLabel && (
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {statusLabel}
                </span>
              )}
            </label>
          );
        })}
      </fieldset>
      {!result && !hideSubmitButton && (
        <button
          type="button"
          onClick={() => onSubmit({ kind: 'multiple_select', choiceIds: selectedIds })}
          className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          Submit Selection
        </button>
      )}
    </div>
  );
}

function ShortAnswerPlayer({item,result,initialValue='',hideSubmitButton,onAnswerChange,onSubmit}:{
  item:ShortAnswerItem;result:EvaluationResult|null;initialValue?:string;hideSubmitButton:boolean;
  onAnswerChange?:(a:LearnerAnswer)=>void;onSubmit:(a: LearnerAnswer)=>void;
}){
  const [value,setValue]=useState(initialValue);
  return <form className="space-y-4" onSubmit={e=>{e.preventDefault();if(!result&&!hideSubmitButton)onSubmit({kind:'exact_text',answers:[value]});}}>
    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{item.content.question}</h3>
    <label className="block text-sm text-slate-700 dark:text-slate-300">Your answer
      <input className="holo-input block w-full rounded-xl px-3.5 py-2.5" value={value} disabled={!!result}
       placeholder="Enter your answer" onChange={e=>{setValue(e.target.value);onAnswerChange?.({kind:'exact_text',answers:[e.target.value]});}}/>
    </label>
    {!result&&!hideSubmitButton&&<button type="submit" className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold">Submit Answer</button>}
  </form>;
}

function FillBlankPlayer({
  item,
  result,
  initialAnswers,
  hideSubmitButton = false,
  onAnswerChange,
  onSubmit,
}: {
  item: FillBlankItem;
  result: EvaluationResult | null;
  initialAnswers?: string[];
  hideSubmitButton?: boolean;
  onAnswerChange?: (a: LearnerAnswer) => void;
  onSubmit: (a: LearnerAnswer) => void;
}) {
  const blankCount = Math.max(1, item.content.blanks.length);
  const [answers, setAnswers] = useState<string[]>(() =>
    initialAnswers && initialAnswers.length >= blankCount
      ? initialAnswers.slice(0, blankCount)
      : Array(blankCount).fill('')
  );

  const parts = item.content.prompt.split('{{blank}}');

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!result && !hideSubmitButton) onSubmit({ kind: 'exact_text', answers });
      }}
      className="space-y-4"
    >
      <div className="text-lg leading-relaxed font-medium text-slate-900 dark:text-slate-100 flex flex-wrap items-baseline gap-1.5">
        {parts.map((segment, idx) => (
          <React.Fragment key={idx}>
            <span>{segment}</span>
            {idx < parts.length - 1 && (
              <input
                type="text"
                aria-label={`Blank ${idx + 1}`}
                disabled={result !== null}
                placeholder={item.content.blanks[idx]?.placeholder ?? 'Answer'}
                value={answers[idx] ?? ''}
                onChange={(e) => {
                  const next = [...answers];
                  next[idx] = e.target.value;
                  setAnswers(next);
                  onAnswerChange?.({ kind: 'exact_text', answers: next });
                }}
                className="holo-input inline-block w-44 max-w-full rounded-xl px-3 py-1 text-base text-slate-900 dark:text-slate-100"
              />
            )}
          </React.Fragment>
        ))}
      </div>

      {!result && !hideSubmitButton && (
        <button
          type="submit"
          className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          Submit Answer
        </button>
      )}
    </form>
  );
}

function MatchingPlayer({
  item,
  result,
  initialPairs,
  hideSubmitButton = false,
  onAnswerChange,
  onSubmit,
}: {
  item: MatchingItem;
  result: EvaluationResult | null;
  initialPairs?: Array<{ left: string; right: string }>;
  hideSubmitButton?: boolean;
  onAnswerChange?: (a: LearnerAnswer) => void;
  onSubmit: (a: LearnerAnswer) => void;
}) {
  const shuffledRight = useMemo(() => {
    const arr = deterministicShuffle(item.content.right);
    return arr;
  }, [item.content.right]);

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [connections, setConnections] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    if (initialPairs) {
      for (const p of initialPairs) init[p.left] = p.right;
    }
    return init;
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const leftRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const rightRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [lines, setLines] = useState<Array<{ x1: number; y1: number; x2: number; y2: number; key: string }>>([]);

  useEffect(() => {
    const computeLines = () => {
      const container = containerRef.current;
      if (!container) return;
      const cRect = container.getBoundingClientRect();
      const nextLines: Array<{ x1: number; y1: number; x2: number; y2: number; key: string }> = [];
      for (const [lId, rId] of Object.entries(connections)) {
        const lEl = leftRefs.current[lId];
        const rEl = rightRefs.current[rId];
        if (!lEl || !rEl) continue;
        const lRect = lEl.getBoundingClientRect();
        const rRect = rEl.getBoundingClientRect();
        nextLines.push({
          key: `${lId}-${rId}`,
          x1: lRect.right - cRect.left,
          y1: lRect.top + lRect.height / 2 - cRect.top,
          x2: rRect.left - cRect.left,
          y2: rRect.top + rRect.height / 2 - cRect.top,
        });
      }
      setLines(nextLines);
    };
    computeLines();
    window.addEventListener('resize', computeLines);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(computeLines) : null;
    for (const el of [...Object.values(leftRefs.current), ...Object.values(rightRefs.current)]) {
      if (el) observer?.observe(el);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', computeLines);
    };
  }, [connections, shuffledRight]);

  const handleRightPick = (rightId: string) => {
    if (result) return;
    if (!selectedLeft) return;
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(connections)) {
      if (v !== rightId && k !== selectedLeft) cleaned[k] = v;
    }
    cleaned[selectedLeft] = rightId;
    setConnections(cleaned);
    onAnswerChange?.({
      kind: 'matching_pairs',
      pairs: Object.entries(cleaned).map(([left, right]) => ({ left, right })),
    });
    setSelectedLeft(null);
  };

  const rightToLeft = new Map(Object.entries(connections).map(([l, r]) => [r, l]));
  const leftLabelMap = new Map(item.content.left.map((l) => [l.id, visualLabel(l, item.content.left)]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Select a prompt on the left, then select its match on the right.
        </p>
        {!result && (
          <button
            type="button"
            onClick={() => {
              setConnections({});
              setSelectedLeft(null);
              onAnswerChange?.({ kind: 'matching_pairs', pairs: [] });
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      <div ref={containerRef} className="relative grid grid-cols-1 sm:grid-cols-2 gap-6 sm:gap-12">
        <svg
          className="pointer-events-none absolute inset-0 hidden sm:block h-full w-full"
          aria-hidden="true"
        >
          {lines.map((line) => (
            <line
              key={line.key}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#6366f1"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          ))}
        </svg>

        <div className="space-y-2.5 z-10">
          {item.content.left.map((l, idx) => {
            const active = selectedLeft === l.id;
            const paired = Boolean(connections[l.id]);
            return (
              <button
                key={l.id}
                ref={(el) => {
                  leftRefs.current[l.id] = el;
                }}
                type="button"
                disabled={result !== null}
                onClick={() => setSelectedLeft(active ? null : l.id)}
                className={`holo-card-subtle w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors flex items-center justify-between gap-2 ${
                  active
                    ? 'border-sky-400 bg-indigo-500/15 text-indigo-900 dark:text-sky-100'
                    : paired
                    ? 'border-indigo-400/60 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 hover:border-sky-400/70'
                }`}
              >
                <span>
                  <span className="font-mono text-xs text-slate-400 mr-2">{idx + 1}.</span>
                  <PartImage part={l} />{visualLabel(l, item.content.left)}
                </span>
                {paired && <span className="text-xs text-indigo-500 dark:text-sky-400">Paired</span>}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5 z-10">
          {shuffledRight.map((r) => {
            const matchedLeftId = rightToLeft.get(r.id);
            const matchedLeftLabel = matchedLeftId ? leftLabelMap.get(matchedLeftId) : null;
            return (
              <button
                key={r.id}
                ref={(el) => {
                  rightRefs.current[r.id] = el;
                }}
                type="button"
                disabled={result !== null}
                onClick={() => handleRightPick(r.id)}
                className={`holo-card-subtle w-full rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors flex items-center justify-between gap-2 ${
                  matchedLeftId
                    ? 'border-indigo-400/60 text-slate-900 dark:text-slate-100'
                    : selectedLeft
                    ? 'border-sky-400/60 hover:bg-indigo-500/10'
                    : 'border-slate-200/80 dark:border-slate-700/60 text-slate-800 dark:text-slate-200'
                }`}
              >
                <span><PartImage part={r} />{visualLabel(r, item.content.right)}</span>
                {matchedLeftLabel && (
                  <span className="text-xs font-normal text-indigo-600 dark:text-sky-300 truncate max-w-[120px]">
                    ← {matchedLeftLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!result && !hideSubmitButton && (
        <button
          type="button"
          onClick={() =>
            onSubmit({
              kind: 'matching_pairs',
              pairs: Object.entries(connections).map(([left, right]) => ({ left, right })),
            })
          }
          className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          Submit Matches
        </button>
      )}
    </div>
  );
}

function OrderingPlayer({
  item,
  result,
  revealAnswer,
  initialOrder,
  hideSubmitButton = false,
  onAnswerChange,
  onSubmit,
}: {
  item: OrderingItem;
  result: EvaluationResult | null;
  revealAnswer: boolean;
  initialOrder?: string[];
  hideSubmitButton?: boolean;
  onAnswerChange?: (a: LearnerAnswer) => void;
  onSubmit: (a: LearnerAnswer) => void;
}) {
  const [order, setOrder] = useState<string[]>(() => {
    const ids = item.content.choices.map((c) => c.id);
    if (initialOrder && initialOrder.length === ids.length) {
      return initialOrder;
    }
    if (ids.length <= 1) return ids;
    const shuffled = deterministicShuffle(ids);
    // Avoid starting already solved if there are multiple items
    if (shuffled.every((id, i) => id === item.answer_key.evaluator.correct_order[i])) {
      return [...shuffled.slice(1), shuffled[0]];
    }
    return shuffled;
  });

  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const choices = new Map(item.content.choices.map(c => [c.id, c]));
  const choiceMap = new Map(item.content.choices.map((c) => [c.id, visualLabel(c, item.content.choices)]));

  const moveItem = (from: number, to: number) => {
    if (result || to < 0 || to >= order.length) return;
    const next = [...order];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setOrder(next);
    onAnswerChange?.({ kind: 'sequence_order', order: next });
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {item.content.prompt || 'Order the items'}
        </h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Drag items or use Move Up / Move Down to arrange the correct sequence.
        </p>
      </div>

      <ol className="space-y-2">
        {order.map((id, idx) => {
          const isExactPos =
            revealAnswer && result && item.answer_key.evaluator.correct_order[idx] === id;
          return (
            <li
              key={id}
              draggable={result === null}
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDrop={() => {
                if (dragIdx !== null && dragIdx !== idx) {
                  moveItem(dragIdx, idx);
                }
                setDragIdx(null);
              }}
              className={`holo-card-subtle flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                result && revealAnswer
                  ? isExactPos
                    ? 'border-emerald-500 bg-emerald-500/10'
                    : 'border-rose-500 bg-rose-500/10'
                  : 'border-slate-200/80 dark:border-slate-700/60'
              }`}
            >
              <span className="flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100">
                <span className="font-mono text-xs text-slate-400 tabular-nums w-5">
                  {idx + 1}.
                </span>
                <span><PartImage part={choices.get(id)} />{choiceMap.get(id) ?? id}</span>
              </span>

              {!result && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Move ${choiceMap.get(id) ?? id} up`}
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, idx - 1)}
                    className="holo-btn-secondary rounded-lg p-1.5 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${choiceMap.get(id) ?? id} down`}
                    disabled={idx === order.length - 1}
                    onClick={() => moveItem(idx, idx + 1)}
                    className="holo-btn-secondary rounded-lg p-1.5 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {!result && !hideSubmitButton && (
        <button
          type="button"
          onClick={() => onSubmit({ kind: 'sequence_order', order })}
          className="holo-btn-primary rounded-xl px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0"
        >
          Submit Order
        </button>
      )}
    </div>
  );
}
