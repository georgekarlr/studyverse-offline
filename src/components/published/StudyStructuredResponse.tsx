import { StudyItemImage } from './PublishedMedia';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { validId, type StudyItem } from './published-api';
import {coordinateColumnOrder,readCoordinateMatches,connectCoordinateMatch,coordinatePairDraft} from './study-coordinate-pairs';
import {shuffledStudyChoiceIds} from './study-structured-choice-order';

interface StudyStructuredResponseProps {
  item: StudyItem;
  userResponse?: unknown;
  onResponseChange?: (value: unknown) => void;
  draftSnapshot?: unknown;
  onDraftSnapshotChange?: (value: unknown) => void;
  disabled?: boolean;
}

interface ActivityControls {
  userResponse: unknown;
  onResponseChange?: (value: unknown) => void;
  draftSnapshot?: unknown;
  onDraftSnapshotChange?: (value: unknown) => void;
  disabled: boolean;
}

type LabelledRow = { id: string; label: string; image?: string; alt?: unknown };
type Point = { id: string; x: number; y: number };
type Edge = [string, string];
type Parameter = { id: string; label: string; min: number; max: number; initial: number };

const unavailable = (
  <p role="status" className="rounded-xl border border-slate-700 bg-slate-950/50 p-4 text-sm text-slate-300">
    This activity is missing information needed to answer it.
  </p>
);

const instructionClass = 'whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-200';
const fieldClass = 'sv-field min-h-11 w-full min-w-0';
const controlClass = 'sv-btn sv-btn-secondary min-h-11 disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50';
const maxEdges = 100;
const maxObservations = 2_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function textField(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1_000_000;
}

function readRows<T>(
  input: unknown,
  min: number,
  max: number,
  read: (row: Record<string, unknown>, id: string) => T | null,
): T[] | null {
  if (!Array.isArray(input) || input.length < min || input.length > max) return null;
  const seen = new Set<string>();
  const rows: T[] = [];
  for (const entry of input) {
    const row = asRecord(entry);
    const id = row?.id;
    if (!row || !textField(id, 80) || seen.has(id)) return null;
    const result = read(row, id);
    if (result === null) return null;
    seen.add(id);
    rows.push(result);
  }
  return rows;
}

function readLabels(input: unknown, max: number) {
  return readRows<LabelledRow>(input, 2, max, (row, id) => {
    const label = row.label;
    const image = validId(row.image_asset_id) ? row.image_asset_id : undefined;
    if (!textField(label, 1_000) && !image) return null;
    return { id, label: textField(label, 1_000) ? label : '', image, alt: row.image_alt };
  });
}

function Matching({ left, right, itemId, instructions, ...controls }: ActivityControls & {
  left: LabelledRow[];
  right: LabelledRow[];
  itemId:string;
  instructions?:string;
}) {
  const orderedRight=shuffledStudyChoiceIds(
   right.map(row=>row.id),itemId,'matching')
   .map(id=>right.find(row=>row.id===id)!)
   .filter(Boolean)
   .map((row,i)=>row.image ? {...row,label:'Image '+(i+1)+(row.label?' · '+row.label:'')} : row);
  const [matches, setMatches] = useState(() => {
    const restored = new Map<string, string>();
    const pairs = asRecord(controls.draftSnapshot)?.pairs ?? asRecord(controls.userResponse)?.pairs;
    if (Array.isArray(pairs) && pairs.length <= left.length) {
      for (const pair of pairs) {
        const entry = asRecord(pair);
        const from = left.find(row => row.id === entry?.left);
        const to = right.find(row => row.id === entry?.right);
        if (from && to) restored.set(from.id, to.id);
      }
    }
    return restored;
  });

  const choose = (id: string, value: string) => {
    const next = new Map(matches);
    if (value) next.set(id, value);
    else next.delete(id);
    setMatches(next);
    controls.onDraftSnapshotChange?.({pairs:[...next].map(([from,to])=>({left:from,right:to}))});
    controls.onResponseChange?.(next.size === left.length
      ? { pairs: left.map(row => ({ left: row.id, right: next.get(row.id) })) }
      : null);
  };

  return (
    <fieldset disabled={controls.disabled} className="min-w-0 space-y-3">
      <legend className="mb-3 min-w-0 max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] text-sm text-slate-200">{instructions||"Choose a match for each entry."}</legend>
      {orderedRight.some(option => option.image) && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {orderedRight.filter(option => option.image).map(option => <figure key={option.id} className="min-w-0 rounded-xl border border-slate-700 p-2">
          <StudyItemImage assetId={option.image} alt={option.alt} />
          <figcaption className="mt-1 break-words text-center text-sm">{option.label}</figcaption>
        </figure>)}
      </div>}
      {left.map((row,index) => (
        <label key={row.id} className="grid min-w-0 gap-2 rounded-xl border border-slate-700 bg-slate-950/40 p-3 sm:grid-cols-2 sm:items-center sm:gap-4">
          <span className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-slate-100"><span className="mr-2 text-xs text-slate-400">{index+1}.</span><StudyItemImage assetId={row.image} alt={row.alt}/>{row.label}</span>
          <span className="min-w-0 space-y-1">
          <select className={fieldClass} aria-label={`Match ${index+1}: ${row.label}`} value={matches.get(row.id) ?? ''} onChange={event => choose(row.id, event.target.value)}>
            <option value="">Choose a match</option>
            {orderedRight.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
          {matches.has(row.id)&&<span aria-hidden="true" className="block whitespace-pre-wrap [overflow-wrap:anywhere] text-xs text-slate-300">{orderedRight.find(option=>option.id===matches.get(row.id))?.label}</span>}
          </span>
        </label>
      ))}
      <p role="status" aria-atomic="true" className="text-xs text-slate-300">{matches.size} of {left.length} matched</p>
    </fieldset>
  );
}

function Ordering({ prompt, choices, itemId, ...controls }: ActivityControls & {
  prompt: string;
  choices: LabelledRow[];
  itemId:string;
}) {
  const [draft, setDraft] = useState(() => {
    const saved = asRecord(controls.userResponse)?.order;
    if (Array.isArray(saved) && saved.length === choices.length &&
        new Set(saved).size === choices.length) {
      const restored = saved.map(id => choices.find(choice => choice.id === id));
      if (restored.every(choice => choice !== undefined)) {
        return { order: restored, confirmed: true };
      }
    }
    const shuffled=shuffledStudyChoiceIds(
      choices.map(choice=>choice.id),itemId,'ordering')
      .map(id=>choices.find(choice=>choice.id===id)!)
      .filter(Boolean);
    return { order: shuffled, confirmed: false };
  });
  const { order, confirmed } = draft;
  const [announcement, setAnnouncement] = useState('');
  const movedControl = useRef<HTMLButtonElement | null>(null);
  const firstMoveDown = useRef<HTMLButtonElement | null>(null);
  const focusAfterConfirm = useRef(false);

  useLayoutEffect(() => {
    if(focusAfterConfirm.current){
      focusAfterConfirm.current=false;
      firstMoveDown.current?.focus();
    }else movedControl.current?.focus();
    movedControl.current = null;
  }, [order,confirmed]);

  const chooseOrder = (next: LabelledRow[]) => {
    setDraft({ order: next, confirmed: true });
    controls.onResponseChange?.({ order: next.map(choice => choice.id) });
  };

  const move = (index: number, direction: -1 | 1, control: HTMLButtonElement) => {
    const destination = index + direction;
    if (destination < 0 || destination >= order.length) return;
    const next = order.slice();
    [next[index], next[destination]] = [next[destination], next[index]];
    movedControl.current = control;
    chooseOrder(next);
    setAnnouncement(`${next[destination].label} moved to position ${destination + 1}.`);
  };

  return (
    <fieldset disabled={controls.disabled} className="min-w-0 space-y-3">
      <legend className="mb-3 min-w-0 max-w-full whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-slate-200">{prompt}</legend>
      <ol className="space-y-2">
        {order.map((choice, index) => (
          <li key={choice.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/40 p-2 sm:gap-3 sm:px-3">
            <span aria-hidden="true" className="w-7 shrink-0 text-center text-xs font-semibold tabular-nums text-slate-400">{index + 1}</span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm font-medium text-slate-100"><StudyItemImage assetId={choice.image} alt={choice.alt}/>{choice.label}</span>
            <div className="ml-auto flex shrink-0 gap-1">
              <button type="button" className={`${controlClass} min-w-11 justify-center px-2`}
                aria-label={`Move position ${index+1}: ${choice.label} up`} aria-disabled={index === 0}
                onClick={event => move(index, -1, event.currentTarget)}>
                <ArrowUp aria-hidden="true" className="h-4 w-4" />
              </button>
              <button type="button" className={`${controlClass} min-w-11 justify-center px-2`}
                ref={index===0?firstMoveDown:undefined} aria-label={`Move position ${index+1}: ${choice.label} down`} aria-disabled={index === order.length - 1}
                onClick={event => move(index, 1, event.currentTarget)}>
                <ArrowDown aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <p role="status" aria-atomic="true" className="sr-only">{announcement}</p>
      {!confirmed && <button type="button" className={controlClass} onClick={() => {focusAfterConfirm.current=true;chooseOrder(order);setAnnouncement('Order selected.');}}>Use this order</button>}
    </fieldset>
  );
}

function hasEdge(edges: Edge[], from: string, to: string) {
  return edges.some(([a, b]) => (a === from && b === to) || (a === to && b === from));
}

function readEdges(input: unknown, points: Point[]): Edge[] {
  const saved = asRecord(input)?.edges;
  if (!Array.isArray(saved) || saved.length > maxEdges) return [];
  const ids = new Set(points.map(point => point.id));
  const edges: Edge[] = [];
  for (const edge of saved) {
    if (!Array.isArray(edge) || edge.length !== 2) return [];
    const [from, to] = edge;
    if (typeof from !== 'string' || typeof to !== 'string' || from === to ||
        !ids.has(from) || !ids.has(to) || hasEdge(edges, from, to)) return [];
    edges.push([from, to]);
  }
  return edges;
}

function layoutPoints(points: Point[]) {
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const range = Math.max(maxX - minX, maxY - minY) || 1;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  return new Map(points.map(point => [point.id, {
    x: 50 + (point.x - midX) / range * 80,
    y: 50 + (point.y - midY) / range * 80,
  }]));
}

function LegacyConnectDots({ instructions, points, ...controls }: ActivityControls & {
  instructions: string;
  points: Point[];
}) {
  const [edges, setEdges] = useState(() => readEdges(controls.userResponse, points));
  const [active, setActive] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const positions = layoutPoints(points);
  const number = (id: string) => points.findIndex(point => point.id === id) + 1;

  const save = (next: Edge[]) => {
    setEdges(next);
    controls.onResponseChange?.(next.length ? { edges: next } : null);
  };

  const select = (id: string) => {
    if (!active || active === id) {
      setActive(active ? null : id);
      setMessage(active ? 'Point selection cleared.' : `Point ${number(id)} selected. Choose the next point.`);
      return;
    }
    if (hasEdge(edges, active, id)) {
      setMessage(`Points ${number(active)} and ${number(id)} are already connected.`);
      setActive(id);
      return;
    }
    const next: Edge[] = [...edges, [active, id]];
    if (next.length > maxEdges || new TextEncoder().encode(JSON.stringify({ edges: next })).length > 60_000) {
      setMessage('This drawing is full. Undo a connection to add another.');
      return;
    }
    save(next);
    setMessage(`Connected points ${number(active)} and ${number(id)}. Point ${number(id)} is selected.`);
    setActive(id);
  };

  return (
    <fieldset disabled={controls.disabled} className="min-w-0 space-y-4">
      <legend className={`mb-3 ${instructionClass}`}>{instructions}</legend>
      <svg aria-hidden="true" viewBox="0 0 100 100" className="mx-auto aspect-square w-full max-w-sm rounded-xl border border-slate-700 bg-slate-950/60">
        {edges.map(([from, to]) => {
          const a = positions.get(from)!;
          const b = positions.get(to)!;
          return <line key={JSON.stringify([from, to])} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#a5b4fc" strokeWidth="0.65" />;
        })}
        {points.map((point, index) => {
          const position = positions.get(point.id)!;
          return (
            <g key={point.id}>
              <circle cx={position.x} cy={position.y} r="2.1" fill={active === point.id ? '#c7d2fe' : '#64748b'} />
              <text x={position.x} y={position.y - 3.4} textAnchor="middle" fontSize="3.2" fill="#e2e8f0">{index + 1}</text>
            </g>
          );
        })}
      </svg>
      <p className="text-sm text-slate-300">Choose two points to connect them. Choose the selected point again to start a new line.</p>
      <div className="flex flex-wrap gap-2">
        {points.map((point, index) => (
          <button key={point.id} type="button" aria-pressed={active === point.id}
            aria-label={`Point ${index + 1}, x ${point.x}, y ${point.y}`}
            className={`${controlClass} min-w-11 justify-center aria-pressed:border-indigo-400 aria-pressed:bg-indigo-950`}
            onClick={() => select(point.id)}>
            {index + 1}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={controlClass} disabled={edges.length === 0}
          onClick={() => { save(edges.slice(0, -1)); setActive(null); setMessage('Last connection removed.'); }}>
          Undo connection
        </button>
        <button type="button" className={controlClass} disabled={edges.length === 0 && active === null}
          onClick={() => { save([]); setActive(null); setMessage('Connections cleared.'); }}>
          Clear
        </button>
        <span className="text-sm text-slate-300">{edges.length} {edges.length === 1 ? 'connection' : 'connections'}</span>
      </div>
      <p role="status" className="min-h-5 text-sm text-slate-300">{message}</p>
    </fieldset>
  );
}

function CoordinatePairingDots({instructions,points,itemId,...controls}:ActivityControls&{
 instructions:string;points:Point[];itemId:string;
}) {
 const order=coordinateColumnOrder(points,itemId);
 const byId=new Map(points.map(point=>[point.id,point]));
 const [matches,setMatches]=useState(()=>{
  const draft=asRecord(controls.draftSnapshot);
  return readCoordinateMatches(Array.isArray(draft?.pairs)?draft:controls.userResponse,points);
 });
 const [selected,setSelected]=useState<{side:'x'|'y';id:string}|null>(null);
 const [history,setHistory]=useState<Map<string,string>[]>([]);
 const [message,setMessage]=useState('');
 // Measure the actual button edges, not guessed row centers. This remains
 // aligned with responsive gaps, browser zoom, font scaling and long values.
 type Anchor={x:number;y:number};
 const boardRef=useRef<HTMLDivElement|null>(null);
 const yButtons=useRef(new Map<string,HTMLButtonElement>());
 const xButtons=useRef(new Map<string,HTMLButtonElement>());
 const [anchors,setAnchors]=useState<{y:Map<string,Anchor>;x:Map<string,Anchor>}>(()=>({
  y:new Map(),x:new Map()
 }));
 const usedX=new Set(matches.values());
 const layoutIdentity=JSON.stringify([itemId,order.y,order.x]);
 useLayoutEffect(()=>{
  const board=boardRef.current;
  if(!board)return;
  const measure=()=>{
   const bounds=board.getBoundingClientRect();
   const scaleX=board.offsetWidth?bounds.width/board.offsetWidth:1;
   const scaleY=board.offsetHeight?bounds.height/board.offsetHeight:1;
   const y=new Map<string,Anchor>();
   const x=new Map<string,Anchor>();
   for(const [id,button] of yButtons.current){
    const rect=button.getBoundingClientRect();
    y.set(id,{x:(rect.right-bounds.left)/scaleX,
     y:((rect.top+rect.bottom)/2-bounds.top)/scaleY});
   }
   for(const [id,button] of xButtons.current){
    const rect=button.getBoundingClientRect();
    x.set(id,{x:(rect.left-bounds.left)/scaleX,
     y:((rect.top+rect.bottom)/2-bounds.top)/scaleY});
   }
   const equals=(a:Map<string,Anchor>,b:Map<string,Anchor>)=>
    a.size===b.size&&[...a].every(([id,p])=>{
     const next=b.get(id);
     return next!==undefined&&Math.abs(next.x-p.x)<0.25&&Math.abs(next.y-p.y)<0.25;
    });
   setAnchors(current=>equals(current.y,y)&&equals(current.x,x)?current:{y,x});
  };
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(measure);
  observer?.observe(board);
  for(const button of yButtons.current.values())observer?.observe(button);
  for(const button of xButtons.current.values())observer?.observe(button);
  window.addEventListener('resize',measure);
  measure();
  return ()=>{observer?.disconnect();window.removeEventListener('resize',measure);};
 },[layoutIdentity]);
 const save=(next:Map<string,string>)=>{
  setMatches(next);
  const draft=coordinatePairDraft(next,points);
  controls.onDraftSnapshotChange?.(draft);
  controls.onResponseChange?.(next.size===points.length?draft:null);
 };
 const change=(next:Map<string,string>)=>{
  setHistory(previous=>[...previous.slice(-19),new Map(matches)]);
  save(next);
  setSelected(null);
 };
 const choose=(side:'x'|'y',id:string)=>{
  if(!selected||selected.side===side){
   const next:{side:'x'|'y';id:string}|null=selected?.side===side&&selected.id===id?null:{side,id};
   setSelected(next);
   setMessage(next?side.toUpperCase()+' '+byId.get(id)![side]+' selected. Choose a value on the opposite side.':'Selection cleared.');
   return;
  }
  const yId=side==='y'?id:selected.id;
  const xId=side==='x'?id:selected.id;
  if(matches.get(yId)===xId){
   setSelected(null);setMessage('These values are already connected.');return;
  }
  const replaced=[...matches].filter(([priorY,priorX])=>priorY===yId||priorX===xId).length;
  const next=connectCoordinateMatch(matches,yId,xId);
  change(next);
  setMessage('Connected Y '+byId.get(yId)!.y+' to X '+byId.get(xId)!.x+'. '+
   (replaced?'Replaced '+replaced+' existing '+(replaced===1?'connection':'connections')+'. ':'')+
   next.size+' of '+points.length+' pairs connected.');
 };
 const undo=()=>{
  if(!history.length)return;
  save(new Map(history[history.length-1]));
  setHistory(history.slice(0,-1));
  setSelected(null);
  setMessage('Last connection change undone.');
 };
 const clear=()=>{
  if(matches.size)change(new Map());
  setSelected(null);
  setMessage('Connections cleared.');
 };
 const remove=(yId:string)=>{
  const next=new Map(matches);next.delete(yId);change(next);
  setMessage('Connection for Y '+byId.get(yId)!.y+' removed.');
 };
 const rowClass=controlClass+' h-14 w-full min-w-0 justify-center gap-1 px-1.5 text-sm tabular-nums focus-visible:ring-2 focus-visible:ring-indigo-300 sm:px-3 ';
 const nextSide=selected?.side==='y'?'X':'Y';
 return <fieldset disabled={controls.disabled} className="min-w-0 space-y-4">
  <legend className={'mb-3 '+instructionClass}>{instructions}</legend>
  <p className="text-sm text-slate-300">
   Y values are on the left and X values are on the right; both are shuffled.
   Choose either value first, then connect it to a value in the opposite column.
   Connecting an already used value replaces its old match.
  </p>
  <div className={'flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-3 sm:px-4 '+(selected?'border-indigo-400 bg-indigo-950/60':'border-slate-700 bg-slate-950/40')}>
   <div className="min-w-0 flex-1 space-y-1">
    <p className="text-sm font-semibold text-indigo-100">
     {selected?'Step 2 · Select an '+nextSide+' value':matches.size===points.length?'All pairs connected':'Step 1 · Choose a Y or X value'}
    </p>
    <p className="break-words text-sm text-slate-300">
     {selected?'Selected '+selected.side.toUpperCase()+' = '+byId.get(selected.id)![selected.side]+'. Now choose its matching '+nextSide+' value.':
      matches.size===points.length?'Ready to check your answer, or review a connection below.':
      'Tap or use the keyboard to select a value. Its match goes in the other column.'}
    </p>
   </div>
   {selected&&<button type="button" className={controlClass} onClick={()=>{
    setSelected(null);setMessage('Selection canceled.');
   }}>Cancel selection</button>}
  </div>
  <p role="status" aria-live="polite" className="min-h-5 text-sm text-indigo-100">{message}</p>
  <div className="space-y-1.5">
   <div className="flex items-center justify-between gap-2 text-sm">
    <span className="font-medium text-slate-200">Pairing progress</span>
    <span className="tabular-nums text-indigo-200">{matches.size} of {points.length} connected</span>
   </div>
   <div role="progressbar" aria-label="Connect the Dots pair progress"
    aria-valuemin={0} aria-valuemax={points.length} aria-valuenow={matches.size}
    className="h-2 overflow-hidden rounded-full bg-slate-800">
    <div className="h-full rounded-full bg-indigo-400 transition-[width] duration-150"
     style={{width:(matches.size/points.length*100)+'%'}}/>
   </div>
  </div>
  <div ref={boardRef} className="relative min-w-0">
   <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(2.5rem,0.65fr)_minmax(0,1fr)] gap-x-2 sm:gap-x-4">
   <h3 className="mb-2 text-center text-sm font-semibold text-indigo-200">Y values · left</h3>
   <span aria-hidden="true"/>
   <h3 className="mb-2 text-center text-sm font-semibold text-indigo-200">X values · right</h3>
   <div className="min-w-0 space-y-2">
    {order.y.map((id,index)=>{
     const point=byId.get(id)!;
     const active=selected?.side==='y'&&selected.id===id;
     const connected=matches.has(id);
     return <button key={id} type="button" aria-pressed={active}
      ref={node=>{if(node)yButtons.current.set(id,node);else yButtons.current.delete(id);}}
      aria-label={'Y value '+point.y+', left option '+(index+1)+(connected?', connected':'')}
      className={rowClass+(active?'border-indigo-300 bg-indigo-900 text-white':connected?'border-indigo-500/70 bg-indigo-950/70 text-indigo-100':'')}
      onClick={()=>choose('y',id)}>
       <span className="min-w-0 break-all leading-4 sm:break-normal">{point.y}</span>
       {connected&&<Check aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-300"/>}
      </button>;
    })}
   </div>
   <div className="min-w-0" aria-hidden="true"/>
   <div className="min-w-0 space-y-2">
    {order.x.map((id,index)=>{
     const point=byId.get(id)!;
     const active=selected?.side==='x'&&selected.id===id;
     const connected=usedX.has(id);
     return <button key={id} type="button" aria-pressed={active}
      ref={node=>{if(node)xButtons.current.set(id,node);else xButtons.current.delete(id);}}
      aria-label={'X value '+point.x+', right option '+(index+1)+(connected?', connected':'')}
      className={rowClass+(active?'border-indigo-300 bg-indigo-900 text-white':connected?'border-indigo-500/70 bg-indigo-950/70 text-indigo-100':'')}
      onClick={()=>choose('x',id)}>
       <span className="min-w-0 break-all leading-4 sm:break-normal">{point.x}</span>
       {connected&&<Check aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-300"/>}
      </button>;
    })}
   </div>
   </div>
   <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
    {[...matches].map(([yId,xId])=>{
     const from=anchors.y.get(yId),to=anchors.x.get(xId);
     return from&&to?<line key={yId} x1={from.x} y1={from.y}
      x2={to.x} y2={to.y} stroke="#a5b4fc" strokeWidth="2.5"
      strokeDasharray="6 5" strokeLinecap="round"/>:null;
    })}
    {order.y.map(id=>{
     const point=anchors.y.get(id);
     return point?<circle key={'y:'+id} cx={point.x} cy={point.y} r="4.5"
      fill={matches.has(id)?'#818cf8':'#334155'} stroke="#e0e7ff" strokeWidth="1.5"/>:null;
    })}
    {order.x.map(id=>{
     const point=anchors.x.get(id);
     return point?<circle key={'x:'+id} cx={point.x} cy={point.y} r="4.5"
      fill={usedX.has(id)?'#818cf8':'#334155'} stroke="#e0e7ff" strokeWidth="1.5"/>:null;
    })}
   </svg>
  </div>
  <div className="flex flex-wrap items-center gap-2">
   <button type="button" className={controlClass} disabled={!history.length} onClick={undo}>Undo connection</button>
   <button type="button" className={controlClass} disabled={!matches.size&&!selected} onClick={clear}>Clear</button>
  </div>
  {matches.size>0&&<details className="rounded-xl border border-slate-700 bg-slate-950/40 p-3">
   <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-indigo-200 focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-indigo-400">
    Review or remove connections ({matches.size})
   </summary>
   <ul className="mt-3 grid gap-2 sm:grid-cols-2">
    {points.filter(point=>matches.has(point.id)).map(point=>{
     const x=byId.get(matches.get(point.id)!)!;
     return <li key={point.id} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950/40 p-2 text-xs text-slate-200">
      <span className="min-w-0 break-words">Y {point.y} → X {x.x}</span>
      <button type="button" className="min-h-11 shrink-0 rounded-md px-2 text-indigo-200 underline hover:text-white focus-visible:ring-2 focus-visible:ring-indigo-300"
       aria-label={'Remove connection Y '+point.y+' to X '+x.x} onClick={()=>remove(point.id)}>Remove</button>
     </li>;
    })}
   </ul>
  </details>}
  <p className="text-xs text-slate-400">
   Completion-only practice: connections are saved as your response, not an official correctness score.
  </p>
 </fieldset>;
}

function ConnectDots({instructions,points,itemId,...controls}:ActivityControls&{
 instructions:string;points:Point[];itemId:string;
}) {
 // Historical unfinished point drawings remain editable until replaced by choice.
 const [legacyDrawing,setLegacyDrawing]=useState(()=>
  Array.isArray(asRecord(controls.userResponse)?.edges));
 if(legacyDrawing)return <div className="space-y-3">
  <p role="status" className="rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-200">
   This unfinished response uses the previous point-drawing layout. Continue it or start X/Y matching instead.
  </p>
  <LegacyConnectDots {...controls} instructions={instructions} points={points}/>
  {!controls.disabled&&<button type="button" className={controlClass}
   onClick={()=>{controls.onResponseChange?.(null);controls.onDraftSnapshotChange?.(null);setLegacyDrawing(false);}}>
   Start X/Y matching instead
  </button>}
 </div>;
 return <CoordinatePairingDots {...controls} instructions={instructions} points={points} itemId={itemId}/>;
}

function Simulation({ scenario, instructions, parameters, ...controls }: ActivityControls & {
  scenario: string;
  instructions: string;
  parameters: Parameter[];
}) {
  const observationId = useId();
  const original = asRecord(controls.userResponse);
  const [settings, setSettings] = useState(() => {
    const saved = Array.isArray(original?.parameters) ? original.parameters : [];
    return parameters.map(parameter => {
      const value = asRecord(saved.find(entry => asRecord(entry)?.id === parameter.id))?.value;
      return coordinate(value) && value >= parameter.min && value <= parameter.max ? value : parameter.initial;
    });
  });
  const [observation, setObservation] = useState(
    typeof original?.observation === 'string' ? original.observation.slice(0, maxObservations) : '',
  );
  const [confirmed, setConfirmed] = useState(original !== null);
  const save = (next: number[], note: string) => {
    setSettings(next);
    setObservation(note);
    setConfirmed(true);
    controls.onResponseChange?.({
      parameters: parameters.map((parameter, index) => ({ id: parameter.id, value: next[index] })),
      ...(note.trim() ? { observation: note.trim() } : {}),
    });
  };

  return (
    <fieldset disabled={controls.disabled} className="min-w-0 space-y-4">
      <legend className={`mb-3 ${instructionClass}`}>{scenario}</legend>
      <p className={instructionClass}>{instructions}</p>
      {parameters.map((parameter, index) => (
        <label key={parameter.id} className="block min-w-0 space-y-1 rounded-xl border border-slate-700 bg-slate-950/40 px-4 py-3">
          <span className="block break-words text-sm font-medium text-slate-100">{parameter.label}</span>
          <input type="range" min={parameter.min} max={parameter.max} step="any"
            value={settings[index]} className="block h-11 w-full cursor-pointer accent-indigo-400 disabled:cursor-default"
            onChange={event => {
              const value = event.target.valueAsNumber;
              if (!coordinate(value) || value < parameter.min || value > parameter.max) return;
              const next = settings.slice();
              next[index] = value;
              save(next, observation);
            }}
          />
          <span aria-hidden="true" className="flex flex-wrap justify-between gap-2 text-xs tabular-nums text-slate-400">
            <span>{parameter.min}</span>
            <span className="font-semibold text-slate-100">{Number(settings[index].toPrecision(8))}</span>
            <span>{parameter.max}</span>
          </span>
        </label>
      ))}
      <div className="space-y-2">
        <label htmlFor={observationId} className="block text-sm font-medium text-slate-100">Observations (optional)</label>
        <textarea id={observationId} value={observation} rows={3} maxLength={maxObservations}
          className={`${fieldClass} resize-y`} onChange={event => save(settings, event.target.value)} />
      </div>
      {!confirmed && <button type="button" className={controlClass} onClick={() => save(settings, observation)}>Use starting values</button>}
    </fieldset>
  );
}

export function StudyStructuredResponse({
  item, userResponse, onResponseChange, draftSnapshot, onDraftSnapshotChange, disabled = false,
}: StudyStructuredResponseProps) {
  const content = asRecord(item.content);
  if (!content) return unavailable;
  const controls = { userResponse, onResponseChange, draftSnapshot, onDraftSnapshotChange,
    disabled: disabled || !onResponseChange };
  const { prompt, instructions, scenario } = content;

  switch (item.item_type) {
    case 'matching': {
      const left = readLabels(content.left, 30);
      const right = readLabels(content.right, 30);
      return left && right ? <Matching {...controls} left={left} right={right} itemId={item.id} instructions={textField(instructions,4_000)?instructions:undefined}/> : unavailable;
    }
    case 'ordering': {
      const choices = readLabels(content.choices, 100);
      const title = textField(prompt, 4_000) ? prompt : validId(content.image_asset_id) ? 'Arrange the choices in order.' : '';
      return choices && title
        ? <Ordering {...controls} prompt={title} choices={choices} itemId={item.id}/>
        : unavailable;
    }
    case 'connect_dots': {
      const points = readRows<Point>(content.points, 2, 100, (row, id) => {
        const { x, y } = row;
        return coordinate(x) && coordinate(y) ? { id, x, y } : null;
      });
      return points && textField(instructions, 4_000)
        ? <ConnectDots {...controls} instructions={instructions} points={points} itemId={item.id} />
        : unavailable;
    }
    case 'simulation': {
      const parameters = readRows<Parameter>(content.parameters, 1, 30, (row, id) => {
        const { label, min, max, initial } = row;
        return textField(label, 200) && coordinate(min) && coordinate(max) && coordinate(initial) &&
          min < max && initial >= min && initial <= max ? { id, label, min, max, initial } : null;
      });
      return parameters && textField(scenario, 4_000) && textField(instructions, 4_000)
        ? <Simulation {...controls} scenario={scenario} instructions={instructions} parameters={parameters} />
        : unavailable;
    }
    default:
      return unavailable;
  }
}
