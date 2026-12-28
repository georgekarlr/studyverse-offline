import { Fragment, useId, useState } from 'react';
import { Check, RotateCw } from 'lucide-react';
import { validId, type StudyItem } from './published-api';
import { StudyMediaActivity, StudyItemImage } from './PublishedMedia';
import { StudyStructuredResponse } from './StudyStructuredResponse';


interface StudyItemRendererProps {
  item: StudyItem;
  userResponse?: unknown;
  onResponseChange: (value: unknown) => void;
  draftSnapshot?: unknown;
  onDraftSnapshotChange?: (value: unknown) => void;
  disabled?: boolean;
  hideAnswerUntilCompletion?: boolean;
}

const fieldClass = 'sv-field min-h-11 w-full text-base';
const promptClass = 'min-w-0 max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] text-base leading-relaxed text-slate-200';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function readRows(value: unknown, labelField: string): { id: string; label: string; image?: string; alt?: unknown }[] {
  if (!Array.isArray(value)) return [];
  const rows: { id: string; label: string; image?: string; alt?: unknown }[] = [];
  const ids = new Set<string>();
  for (const valueRow of value) {
    const row = asRecord(valueRow);
    const id = text(row.id);
    const label = text(row[labelField]);
    const image = labelField === 'text' && validId(row.image_asset_id) ? row.image_asset_id : undefined;
    if (!id.trim() || (!label.trim() && !image) || ids.has(id)) return [];
    ids.add(id);
    rows.push({ id, label, image, alt: row.image_alt });
  }
  return rows;
}

function UnavailableActivity() {
  return (
    <p className="rounded-xl border border-slate-700 p-4 text-sm text-slate-300">
      This activity is unavailable. You can continue to another item.
    </p>
  );
}

function ChoiceResponse({ item, userResponse, onResponseChange, disabled }: StudyItemRendererProps) {
  const name = useId();
  const instructionsId = useId();
  const content = item.content;
  const choices = readRows(content.options ?? content.choices, 'text');
  if (choices.length < 2 || (!text(content.question).trim() && !validId(content.image_asset_id))) return <UnavailableActivity />;

  const multiple = item.item_type === 'multiple_select';
  const response = asRecord(userResponse);
  const selected = Array.isArray(response.values) ? response.values : [];
  return (
    <fieldset disabled={disabled} aria-describedby={instructionsId} className="min-w-0 space-y-3 disabled:opacity-70">
      <legend className={promptClass}>{text(content.question).trim() || 'Choose your answer'}</legend>
      <p id={instructionsId} className="text-sm text-slate-400">{multiple ? 'Select all that apply.' : 'Select one answer.'}</p>
      <div className="space-y-2">
        {choices.map(choice => {
          const checked = multiple ? selected.includes(choice.id) : response.value === choice.id;
          return (
            <label key={choice.id} className={'flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm focus-within:ring-2 focus-within:ring-indigo-400 ' +
              (checked ? 'border-indigo-400 bg-indigo-950 text-white' : 'border-slate-700 bg-slate-950/50 text-slate-200 hover:border-slate-500')}>
              <input
                className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-500"
                type={multiple ? 'checkbox' : 'radio'}
                name={name}
                value={choice.id}
                checked={checked}
                onChange={event => {
                  if (!multiple) {
                    onResponseChange({ value: choice.id });
                    return;
                  }
                  const next = choices.filter(option => option.id === choice.id
                    ? event.currentTarget.checked
                    : selected.includes(option.id)).map(option => option.id);
                  onResponseChange(next.length ? { values: next } : null);
                }}
              />
              <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] leading-6">
                <StudyItemImage assetId={choice.image} alt={choice.alt} />{choice.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function FillBlankResponse({ item, userResponse, draftSnapshot, onDraftSnapshotChange, onResponseChange, disabled }: StudyItemRendererProps) {
  const content = item.content;
  const blanks = readRows(content.blanks, 'placeholder');
  const prompt = text(content.prompt) || text(content.question);
  const segments = prompt.split('{{blank}}');
  const sentenceId = useId();
  const [draft, setDraft] = useState<ReadonlyMap<string, string>>(() => {
    const restored = new Map<string,string>();
    const partial = asRecord(draftSnapshot);
    const response = asRecord(userResponse);
    const rows = Array.isArray(partial.blanks) ? partial.blanks :
      Array.isArray(response.blanks) ? response.blanks : [];
    for (const row of rows) {
      const { id, value } = asRecord(row);
      if (typeof id === 'string' && typeof value === 'string' && blanks.some(blank => blank.id === id)) {
        restored.set(id, value);
      }
    }
    if(blanks.length===1&&!restored.has(blanks[0].id)&&typeof response.value==='string')
      restored.set(blanks[0].id,response.value);
    return restored;
  });

  if (content.blanks === undefined && segments.length === 1) {
    return <WrittenResponse item={item} userResponse={userResponse} draftSnapshot={draftSnapshot} onDraftSnapshotChange={onDraftSnapshotChange} disabled={disabled} onResponseChange={onResponseChange} />;
  }
  if (!blanks.length || segments.length !== blanks.length + 1) return <UnavailableActivity />;

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <legend className="sr-only">Fill in the blank</legend>
      <p id={sentenceId} className="sr-only">{segments.map((segment,index)=>index===0?segment:` [Blank ${index}] ${segment}`).join('')}</p>
      <div className={promptClass}>
        {segments.map((segment, index) => (
          <Fragment key={index}>
            {index > 0 && <input
              type="text"
              aria-label={'Blank ' + index}
              aria-describedby={sentenceId}
              className="sv-field my-1 inline-block min-h-11 w-40 max-w-full align-middle text-base"
              value={draft.get(blanks[index - 1].id) ?? ''}
              onChange={event => {
                const next = new Map(draft).set(blanks[index - 1].id, event.currentTarget.value);
                setDraft(next);
                const answers = blanks.map(({ id }) => ({ id, value: next.get(id) ?? '' }));
                onDraftSnapshotChange?.({blanks:answers});
                onResponseChange(answers.every(answer => answer.value.trim())
                  ? answers.length === 1 ? { value: answers[0].value } : { blanks: answers }
                  : null);
              }}
            />}
            {segment}
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}

function WrittenResponse({ item, userResponse, draftSnapshot, onDraftSnapshotChange, onResponseChange, disabled }: StudyItemRendererProps) {
  const { content, item_type } = item;
  const prompt = text(content.prompt) || text(content.question);
  const essay = item_type === 'essay';
  const expression = item_type === 'math_expression';
  const numeric = item_type === 'math_numeric';
  const unit = text(content.unit);
  const wordMinimum = content.suggested_min_words;
  const [draft, setDraft] = useState(() => {
    if(typeof draftSnapshot==='string')return draftSnapshot;
    const saved=asRecord(userResponse).value;
    return typeof saved==='string'||typeof saved==='number'?String(saved):'';
  });
  const words = draft.trim() ? draft.trim().split(/\s+/).length : 0;
  const helpId = useId();
  const promptId = useId();
  const descriptionIds = [prompt ? promptId : '', essay || (expression && content.input_mode) ? helpId : ''].filter(Boolean).join(' ') || undefined;
  const label = numeric ? (unit && unit !== 'unitless' ? 'Numeric answer (' + unit + ')' : 'Numeric answer')
    : expression ? 'Math expression' : 'Your answer';

  function changeText(value: string) {
    setDraft(value);
    onDraftSnapshotChange?.(value);
    onResponseChange(value.trim() ? { value } : null);
  }

  return (
    <div className="min-w-0 space-y-4">
      {prompt && <p id={promptId} className={promptClass}>{prompt}</p>}
      <label className="block space-y-2 text-sm font-medium text-slate-200">
        <span className="[overflow-wrap:anywhere]">{label}</span>
        {numeric ? (
          <input type="number" step="any" inputMode="decimal" disabled={disabled} className={fieldClass} aria-describedby={descriptionIds}
            value={draft}
            onChange={event => {
              const raw=event.currentTarget.value;
              setDraft(raw);
              onDraftSnapshotChange?.(raw);
              const value=event.currentTarget.valueAsNumber;
              onResponseChange(Number.isFinite(value) ? { value } : null);
            }} />
        ) : essay ? (
          <textarea rows={7} disabled={disabled} value={draft} className={fieldClass + ' resize-y'}
            aria-describedby={descriptionIds} onChange={event => changeText(event.currentTarget.value)} />
        ) : (
          <input type="text" disabled={disabled} value={draft} className={fieldClass}
            aria-describedby={descriptionIds}
            placeholder={text(content.placeholder) || undefined}
            onChange={event => changeText(event.currentTarget.value)} />
        )}
      </label>
      {essay && (
        <p id={helpId} className="text-sm text-slate-400">
          {words} {words === 1 ? 'word' : 'words'}
          {typeof wordMinimum === 'number' && wordMinimum > 0 && ' · Suggested minimum: ' + wordMinimum}
        </p>
      )}
      {expression && typeof content.input_mode==='string' && (
        <p id={helpId} className="[overflow-wrap:anywhere] text-sm text-slate-400">Input format: {content.input_mode}</p>
      )}
    </div>
  );
}

function FlashcardResponse({
  item,userResponse,onResponseChange,disabled,hideAnswerUntilCompletion
}:StudyItemRendererProps){
  const [flipped,setFlipped]=useState(false);
  const {content}=item;
  const front=text(content.front)||text(content.question);
  const back=text(content.back)||text(content.answer);
  const rating=asRecord(userResponse).recall;
  const reverse=asRecord(content.back_image);
  const face=flipped&&!hideAnswerUntilCompletion?reverse:content;
  if((!front&&!validId(content.image_asset_id))||(!back&&!validId(reverse.image_asset_id)&&!hideAnswerUntilCompletion))return <UnavailableActivity/>;
  return <div className="space-y-3">
    <StudyItemImage assetId={face.image_asset_id} alt={face.image_alt}/>
    {hideAnswerUntilCompletion?(
      <div className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-slate-700 bg-slate-950/50 px-4 py-6 text-center">
        <span className="text-xs font-semibold text-indigo-200">Flashcard · Answer hidden until completion</span>
        <span className={promptClass}>{front}</span>
      </div>
    ):(
      <button type="button" disabled={disabled} aria-pressed={flipped}
        onClick={()=>setFlipped(value=>!value)}
        className="flex min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border border-slate-700 bg-slate-950/50 px-4 py-6 text-center hover:border-indigo-400 focus-visible:ring-2 focus-visible:ring-indigo-400">
        <span className="inline-flex items-center gap-2 text-sm text-indigo-200">
          <RotateCw className="h-4 w-4" aria-hidden="true"/>
          {flipped?'Show prompt':'Flip to show answer'}
        </span>
        <span className={promptClass}>{flipped?back:front}</span>
      </button>
    )}
    <p className="text-xs text-slate-400">
      Flipping does not mark a flashcard correct. Rate how well you remembered it.
    </p>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Flashcard recall rating">
      <button type="button" disabled={disabled||(!flipped&&!hideAnswerUntilCompletion)}
        aria-pressed={rating==='known'} className={'sv-btn min-h-11 '+(rating==='known'?'sv-btn-primary':'sv-btn-secondary')}
        onClick={()=>onResponseChange({recall:'known'})}>
        <Check className="h-4 w-4" aria-hidden="true"/> I knew it
      </button>
      <button type="button" disabled={disabled||(!flipped&&!hideAnswerUntilCompletion)}
        aria-pressed={rating==='missed'} className={'sv-btn min-h-11 '+(rating==='missed'?'sv-btn-primary':'sv-btn-secondary')}
        onClick={()=>onResponseChange({recall:'missed'})}>
        Need more practice
      </button>
    </div>
  </div>;
}

function StudyItemAnswer(props: StudyItemRendererProps) {
  if (!props.item.content || typeof props.item.content !== 'object' || Array.isArray(props.item.content)) {
    return <UnavailableActivity />;
  }
  switch (props.item.item_type) {
    case 'multiple_choice':
    case 'multiple_select':
      return <ChoiceResponse {...props} />;
    case 'flashcard':
      return <FlashcardResponse {...props} />;
    case 'fill_blank':
      return <FillBlankResponse {...props} />;
    case 'short_answer':
    case 'exact_text':
    case 'essay':
    case 'math_numeric':
    case 'math_expression':
      return <WrittenResponse {...props} />;
    case 'matching':
    case 'ordering':
    case 'connect_dots':
    case 'simulation':
      return <StudyStructuredResponse {...props} />;
    case 'document':
    case 'diagram':
    case 'audio':
    case 'video':
      return <StudyMediaActivity {...props} />;
    default:
      return <UnavailableActivity />;
  }
}

/** Shared visual attached before the existing response, without changing answer semantics. */
export function StudyItemRenderer(props:StudyItemRendererProps){
 return <div className="min-w-0 space-y-4">
  {props.item.item_type!=='flashcard' && <StudyItemImage key={String(props.item.content?.image_asset_id??'none')+':'+props.item.id}
   assetId={props.item.content?.image_asset_id} alt={props.item.content?.image_alt}
   />}
  <StudyItemAnswer key={props.item.id} {...props}/>
 </div>;
}
