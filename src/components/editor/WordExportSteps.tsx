import { useState } from 'react';
import { ArrowDown, ArrowUp, Search } from 'lucide-react';
import {
  MAX_WORD_ITEMS, MAX_WORD_SETS, WORD_LABELS, WORD_TYPES, wordQuestion,
  type WordAnswers, type WordEntry, type WordGroup, type WordOrder, type WordSource,
} from '../../engine/studyWordExport';
import { link, muted, secondary } from '../ui/WorkspaceUi';

const field = 'holo-input min-h-11 w-full min-w-0 rounded-xl px-3 py-2 text-sm font-normal';
const checkbox = 'size-5 shrink-0 accent-indigo-600 dark:accent-sky-400';
const row = (active: boolean) => 'flex min-w-0 items-center gap-3 rounded-xl border p-3 text-sm ' +
  (active ? 'border-indigo-400/50 bg-indigo-500/5 dark:border-sky-400/50' : 'border-slate-400/30');
const groups: Record<WordGroup, string> = {
  none: 'Mixed items', set: 'Study sets', type: 'Item types', both: 'Study sets, then types',
};
const orders: Record<WordOrder, string> = {
  custom: 'Custom order', original: 'Original order', random: 'Randomized order',
};
const keys: Record<WordAnswers, string> = {
  none: 'No answers', inline: 'After each question', end: 'At the end',
};
export type WordLayout = { group: WordGroup; order: WordOrder; answers: WordAnswers };

function SearchField({label, value, setValue}: {label: string; value: string; setValue: (text: string) => void}) {
  return <label className="relative block min-w-0">
    <Search size={17} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/>
    <input type="search" aria-label={label} placeholder={label} className={field+' pl-10'}
      value={value} onChange={e=>setValue(e.target.value)}/>
  </label>;
}

export function SetStep({sources, ids, toggle}: {
  sources: readonly WordSource[]; ids: readonly string[]; toggle: (id:string, checked:boolean)=>void;
}) {
  const [query,setQuery] = useState('');
  const matches = sources.filter(s=>s.title.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <p className={muted}>Choose up to {MAX_WORD_SETS} saved study sets. You can pick individual questions next.</p>
    {sources.length>5 && <SearchField label="Search study sets" value={query} setValue={setQuery}/>}
    {ids.length===MAX_WORD_SETS && <p role="status" className={muted}>You’ve selected {MAX_WORD_SETS} sets. Deselect a set to add another.</p>}
    <div className="space-y-2">
      {matches.map(s=>{
        const checked=ids.includes(s.id);
        const disabled=!s.items.length || (!checked && ids.length>=MAX_WORD_SETS);
        return <label key={s.id} className={row(checked)+(disabled?' opacity-60':' cursor-pointer')}>
          <input type="checkbox" className={checkbox} checked={checked} disabled={disabled}
            onChange={e=>toggle(s.id,e.target.checked)}/>
          <span className="min-w-0 flex-1 font-semibold">{s.title || 'Untitled set'}</span>
          <span className="shrink-0 text-xs tabular-nums">{s.items.length ? s.items.length+' '+(s.items.length===1?'item':'items') : 'Empty'}</span>
        </label>;
      })}
      {!matches.length && <p className={muted}>No study sets match your search.</p>}
    </div>
  </>;
}

function Question({entry}: {entry:WordEntry}) {
  return <span className="block min-w-0 flex-1 text-sm">
    <span className="block whitespace-pre-wrap">{wordQuestion(entry.data) || 'Incomplete question'}</span>
    <span className="mt-1 block text-xs text-slate-600 dark:text-slate-300">
      {entry.setTitle || 'Untitled set'} · {WORD_LABELS[entry.data.item_type]}
    </span>
  </span>;
}

const matchesText = (entry:WordEntry, needle:string) =>
  !needle || (wordQuestion(entry.data)+' '+entry.setTitle).toLowerCase().includes(needle);

export function QuestionStep({catalog, selection, change, editorTitle}: {
  catalog:WordEntry[]; selection:ReadonlySet<string>; change:(entries:WordEntry[],checked:boolean)=>void; editorTitle?:string;
}) {
  const [query,setQuery] = useState('');
  const [type,setType] = useState('all');
  const [limit,setLimit] = useState(50);
  const needle=query.trim().toLowerCase();
  const matches=catalog.filter(e=>(type==='all'||e.data.item_type===type) && matchesText(e,needle));
  const full=selection.size>=MAX_WORD_ITEMS;
  const available=WORD_TYPES.filter(t=>catalog.some(e=>e.data.item_type===t));
  return <>
    {editorTitle!==undefined && <p className={muted}>Exporting <strong>{editorTitle||'this set'}</strong> from the editor, including unsaved edits.</p>}
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-sm font-semibold">Include item types</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {available.map(t=>{
          const entries=catalog.filter(e=>e.data.item_type===t);
          const count=entries.filter(e=>selection.has(e.key)).length;
          return <label key={t} className={row(count>0)+' cursor-pointer'}>
            <input type="checkbox" className={checkbox} checked={count===entries.length}
              disabled={full&&!count} ref={el=>{if(el)el.indeterminate=count>0&&count<entries.length;}}
              onChange={ev=>change(entries,!full&&ev.target.checked)}/>
            <span className="flex-1">{WORD_LABELS[t]}</span>
            <span className="text-xs tabular-nums">{count}/{entries.length}</span>
          </label>;
        })}
      </div>
    </fieldset>
    {catalog.length>MAX_WORD_ITEMS && <p className="text-sm text-amber-800 dark:text-amber-200">
      Each export holds up to {MAX_WORD_ITEMS.toLocaleString()} items. Exclude items to make room for others.
    </p>}
    <div className="flex flex-wrap items-center gap-x-4 text-sm">
      <strong className="mr-auto" role="status">{selection.size} of {catalog.length} selected</strong>
      <button type="button" className={link} disabled={full||selection.size===catalog.length} onClick={()=>change(catalog,true)}>Include all</button>
      <button type="button" className={link} disabled={!selection.size} onClick={()=>change(catalog,false)}>Exclude all</button>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
      <SearchField label="Search questions" value={query} setValue={text=>{setQuery(text);setLimit(50);}}/>
      <select className={field} aria-label="Filter item type" value={type} onChange={e=>{setType(e.target.value);setLimit(50);}}>
        <option value="all">All item types</option>
        {available.map(t=><option key={t} value={t}>{WORD_LABELS[t]}</option>)}
      </select>
    </div>
    {(needle||type!=='all') && <p className={muted}>Filters only change what you see. Include all and Exclude all apply to every question.</p>}
    <div className="space-y-2">
      {matches.slice(0,limit).map(entry=>{
        const checked=selection.has(entry.key);
        return <label key={entry.key} className={row(checked)+' cursor-pointer'}>
          <input type="checkbox" className={checkbox} checked={checked} disabled={full&&!checked}
            onChange={e=>change([entry],e.target.checked)}/>
          <Question entry={entry}/>
        </label>;
      })}
      {!matches.length && <p className={muted}>No questions match these filters.</p>}
      {matches.length>limit && <button type="button" className={secondary} onClick={()=>setLimit(limit+50)}>
        Show more ({matches.length-limit} remaining)
      </button>}
    </div>
  </>;
}

function CustomOrder({entries,move}: {entries:WordEntry[];move:(from:number,to:number)=>void}) {
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(40);
  const needle=query.trim().toLowerCase();
  const matches=entries.map((entry,index)=>({entry,index})).filter(({entry})=>matchesText(entry,needle));
  const arrow='holo-btn-secondary grid size-11 place-items-center rounded-xl disabled:opacity-40';
  return <div className="space-y-2">
    <h4 className="font-semibold">Arrange questions</h4>
    <p className={muted}>Use the arrows or enter a position from 1 to {entries.length}. Positions refer to the full selection.</p>
    {entries.length>8 && <SearchField label="Find a question to move" value={query} setValue={text=>{setQuery(text);setLimit(40);}}/>}
    {matches.slice(0,limit).map(({entry,index})=>
      <div key={entry.key} className="flex flex-col gap-2 rounded-xl border border-slate-400/30 p-3 sm:flex-row sm:items-center">
        <Question entry={entry}/>
        <div className="flex shrink-0 items-center justify-end gap-1.5">
          <input key={index} type="number" min={1} max={entries.length} defaultValue={index+1}
            aria-label={'Move question '+(index+1)+' to position'} className="holo-input min-h-11 w-20 rounded-xl px-2 text-sm"
            onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}
            onBlur={e=>{
              const position=e.currentTarget.valueAsNumber;
              if(Number.isInteger(position)&&position>=1&&position<=entries.length)move(index,position-1);
              else e.currentTarget.value=String(index+1);
            }}/>
          <button type="button" className={arrow} aria-label={'Move question '+(index+1)+' up'}
            disabled={index===0} onClick={()=>move(index,index-1)}><ArrowUp size={16} aria-hidden="true"/></button>
          <button type="button" className={arrow} aria-label={'Move question '+(index+1)+' down'}
            disabled={index===entries.length-1} onClick={()=>move(index,index+1)}><ArrowDown size={16} aria-hidden="true"/></button>
        </div>
      </div>)}
    {!matches.length && <p className={muted}>No matching questions.</p>}
    {matches.length>limit && <button type="button" className={secondary} onClick={()=>setLimit(limit+40)}>
      Show more ({matches.length-limit} remaining)
    </button>}
  </div>;
}

export function LayoutStep({entries, multiple, layout, change, move}: {
  entries:WordEntry[]; multiple:boolean; layout:WordLayout; change:(next:WordLayout)=>void; move:(from:number,to:number)=>void;
}) {
  return <>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-semibold">Group by
        <select className={field+' mt-1.5'} value={layout.group} onChange={e=>change({...layout,group:e.target.value as WordGroup})}>
          {Object.entries(groups).map(([key,label])=> (multiple||key==='none'||key==='type') &&
            <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="text-sm font-semibold">Arrangement
        <select className={field+' mt-1.5'} value={layout.order} onChange={e=>change({...layout,order:e.target.value as WordOrder})}>
          {Object.entries(orders).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </div>
    <p className={muted}>{layout.group==='none'?'Questions are numbered continuously without group headings.':
      'Questions stay together by group. Your arrangement applies within each group.'}</p>
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">Answer key</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(keys) as WordAnswers[]).map(key=>
          <label key={key} className={row(layout.answers===key)+' cursor-pointer'}>
            <input type="radio" className={checkbox} name="word-answers" checked={layout.answers===key}
              onChange={()=>change({...layout,answers:key})}/>
            {keys[key]}
          </label>)}
      </div>
    </fieldset>
    {layout.order==='custom' && entries.length>1 && <CustomOrder entries={entries} move={move}/>}
  </>;
}

export function ReviewStep({entries,layout,shuffle}: {
  entries:WordEntry[]; layout:WordLayout; shuffle:()=>void;
}) {
  const [limit,setLimit]=useState(5);
  const counts=new Map<string,number>();
  for(const e of entries)counts.set(e.setId,(counts.get(e.setId)??0)+1);
  const sets=new Map(entries.map(e=>[e.setId,e.setTitle]));
  return <>
    <div className="holo-card-subtle space-y-3 rounded-2xl p-4">
      <h4 className="font-semibold">{entries.length} {entries.length===1?'question':'questions'} from {sets.size} {sets.size===1?'set':'sets'}</h4>
      <ul className="space-y-2 text-sm">
        {Array.from(sets,([id,title])=><li key={id} className="flex justify-between gap-3">
          <span>{title||'Untitled set'}</span><strong className="tabular-nums">{counts.get(id)}</strong>
        </li>)}
      </ul>
      <dl className="grid gap-3 border-t border-slate-400/25 pt-3 text-sm sm:grid-cols-3">
        {[['Grouping',groups[layout.group]],['Arrangement',orders[layout.order]],['Answer key',keys[layout.answers]]].map(([label,value])=>
          <div key={label}><dt className="text-xs text-slate-600 dark:text-slate-300">{label}</dt><dd className="font-semibold">{value}</dd></div>)}
      </dl>
    </div>
    <p className={layout.answers==='none'?muted:'rounded-xl bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200'}>
      The document is created on this device without encryption. {layout.answers==='none'?'Answers are excluded.':'It includes answers. Check who you share it with.'}
    </p>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-semibold">Question order</h4>
      {layout.order==='random' && entries.length>1 && <button type="button" className={link} onClick={shuffle}>Shuffle again</button>}
    </div>
    <ol className="space-y-3">
      {entries.slice(0,limit).map((entry,i)=><li key={entry.key} className="flex items-start gap-3">
        <span className="min-w-7 rounded-lg bg-indigo-500/10 p-1 text-center text-xs font-semibold tabular-nums text-indigo-800 dark:text-sky-200">{i+1}</span>
        <Question entry={entry}/>
      </li>)}
    </ol>
    {entries.length>limit && <button type="button" className={secondary} onClick={()=>setLimit(limit+50)}>
      Show more ({entries.length-limit} remaining)
    </button>}
  </>;
}
