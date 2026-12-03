import { normalizeModuleProposal, summarizeGameAnswer, projectPublicGameItem } from '../../engine/localHtmlModuleSdk';
import type { LearnerAnswer } from '../../types/study';
import { useEffect, useMemo, useRef, useState } from 'react';
import { startPortableRenderer } from '../../engine/portable-player/gateway-renderer.mjs';

interface PortableGamePlayerProps {
  sections: { logic: string; markup: string; style: string };
  item: { id: string } & ReturnType<typeof projectPublicGameItem>;
  onSubmit: (answer: LearnerAnswer) => void;
  onClose: () => void;
}

type Phase = 'idle' | 'starting' | 'playing' | 'failed';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasFields(value: Record<string, unknown>, fields: string[]) {
  return Object.keys(value).length === fields.length && fields.every((field) => Object.hasOwn(value, field));
}

/** Only learner-facing question and option text are sent into the worker. */
function projectItem(item: PortableGamePlayerProps['item']) {
  if(!item.id||item.id.length>36)return null;
  // The canonical host projection contains learner-facing content only.
  // Retain the original MC transport limits and enforce the overall worker limit for every type.
  if(item.item_type==='multiple_choice'||item.item_type==='multiple_select'){
    const c=item.content as {question?:unknown;options?:unknown};
    if(typeof c.question!=='string'||c.question.length>20000||!Array.isArray(c.options)||c.options.length<2||c.options.length>30)return null;
    const seen=new Set<string>();
    for(const o of c.options){
      if(!isRecord(o)||typeof o.id!=='string'||!o.id||o.id.length>80||seen.has(o.id)||typeof o.text!=='string'||o.text.length>1000)return null;
      seen.add(o.id);
    }
  }
  const projected={id:item.id,item_type:item.item_type,schema_version:1,content:item.content};
  if(new TextEncoder().encode(JSON.stringify(projected)).length>47000)return null;
  return projected;
}

export function PortableGamePlayer({ sections, item, onSubmit, onClose }: PortableGamePlayerProps) {
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>('idle');
  const [pending, setPending] = useState<{ answer: LearnerAnswer; text: string } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const shadow = useRef<ShadowRoot | null>(null);
  const closeSession = useRef<(() => void) | null>(null);
  const exit = useRef(onClose);
  exit.current = onClose;
  const { logic, markup, style } = sections;
  const { id, item_type, content } = item;
  const learnerItem = useMemo(() => projectItem({ id, item_type, content }), [id, item_type, content]);

  useEffect(() => {
    if (!run || !learnerItem || !viewport.current) return;
    setPhase('starting');
    setPending(null);
    const host = viewport.current;
    const root = shadow.current?.host === host ? shadow.current : host.attachShadow({ mode: 'closed' });
    shadow.current = root;
    const view = document.createElement('div');
    view.id = 'game-view';
    const baseStyle = document.createElement('style');
    baseStyle.textContent = `
      :host { display: block; contain: layout style paint; color: #e2e8f0; }
      #game-view { display: block; min-height: 20rem; height: min(68vh, 44rem); overflow: auto; background: #0f172a; }
      #game-view button { font: inherit; cursor: pointer; }
      #game-view button:focus-visible { outline: 2px solid #a5b4fc; outline-offset: 3px; }
    `;
    root.replaceChildren(baseStyle, view);
    const channel = new MessageChannel();
    let disposeRenderer: (() => void) | undefined;
    let active = true;
    let booted = false;
    let issued = false;
    let proposed = false;
    let requests = 0;
    const close = () => {
      if (!active) return;
      active = false;
      channel.port1.close();
      disposeRenderer?.();
      root.replaceChildren();
    };
    const fail = () => {
      close();
      setPending(null);
      setPhase('failed');
    };
    const reply = (requestId: number, data: unknown) => channel.port1.postMessage({
      kind: 'reply', requestId, ok: true, data,
    });
    const reject = (requestId: number) => channel.port1.postMessage({
      kind: 'reply', requestId, ok: false, error: 'Invalid answer proposal',
    });
    channel.port1.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!active) return;
      if (!isRecord(data)) return fail();
      if (data.kind === 'error') return fail();
      if (data.kind === 'booted' && hasFields(data, ['kind']) && !booted) {
        booted = true;
        setPhase('playing');
        return;
      }
      if (data.kind === 'interaction_rendered' && hasFields(data, ['kind']) && booted) return;
      const { method, requestId, params } = data;
      if (data.kind !== 'sdk' || typeof requestId !== 'number' || requestId !== ++requests || requests > 64)
        return fail();
      if (method === 'module.getItem' && hasFields(data, ['kind', 'requestId', 'method'])) {
        issued = true;
        reply(requestId, learnerItem);
      } else if (method === 'module.submitAnswer' && hasFields(data, ['kind', 'requestId', 'method', 'params'])) {
        if (!booted || !issued || proposed) return reject(requestId);
        let answer:LearnerAnswer;
        try {answer=normalizeModuleProposal(learnerItem,params);} catch {return reject(requestId);}
        proposed = true;
        setPending({answer,text:summarizeGameAnswer(learnerItem,answer)});
        reply(requestId, { status: 'confirmation_required' });
      } else if (method === 'module.exitToStandard' && hasFields(data, ['kind', 'requestId', 'method'])) {
        close();
        exit.current();
      } else fail();
    };
    channel.port1.onmessageerror = fail;
    closeSession.current = close;
    try {
      const dispose = startPortableRenderer({
        root, view, port: channel.port2,
        createWorker: () => new Worker(new URL('../../engine/portable-player/input-guest-worker.mjs', import.meta.url), { type: 'module' }),
        logic, markup, style,
      });
      if (typeof dispose === 'function') disposeRenderer = dispose;
    } catch {
      channel.port2.close();
      fail();
    }
    return () => {
      close();
      if (closeSession.current === close) closeSession.current = null;
    };
  }, [run, learnerItem, logic, markup, style]);

  const running = phase === 'starting' || phase === 'playing';
  const confirm = () => {
    if (!pending) return;
    closeSession.current?.();
    setRun(0);
    setPhase('idle');
    setPending(null);
    onSubmit(pending.answer);
  };

  return (
    <section aria-label="Installed Game" className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {!running && (
          <button type="button" disabled={!learnerItem} onClick={() => setRun((attempt) => attempt + 1)}
            className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {phase === 'failed' ? 'Try Play again' : 'Play'}
          </button>
        )}
        <button type="button" onClick={() => { closeSession.current?.(); onClose(); }}
          className="min-h-11 rounded-lg border border-slate-600 px-4 text-sm font-semibold text-slate-100">
          Use Study Standard
        </button>
      </div>
      {!learnerItem && <p role="status">This Study Item is unavailable in the installed Game.</p>}
      {phase === 'starting' && <p role="status">Starting Game…</p>}
      {phase === 'failed' && <p role="alert">This saved Game could not run. Try again or use Study Standard.</p>}
      <div ref={viewport} hidden={!running && !run} />
      {pending && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-600 p-3">
          <p role="status" className="text-sm">Game response: {pending.text}</p>
          <button type="button" onClick={confirm}
            className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white">
            Use answer
          </button>
        </div>
      )}
    </section>
  );
}
