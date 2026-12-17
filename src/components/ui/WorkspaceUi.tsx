import { useId, type ReactNode } from 'react';
import { History, type LucideIcon } from 'lucide-react';

export const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500';
export const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ' + focus;
export const primary = 'holo-btn-primary ' + action;
export const secondary = 'holo-btn-secondary ' + action;
export const link = 'text-sm font-semibold text-indigo-700 hover:underline underline-offset-4 dark:text-sky-300 ' + focus;
export const muted = 'text-sm leading-relaxed text-slate-600 dark:text-slate-300';
export const sky = 'relative isolate overflow-hidden bg-[#15194d] bg-[radial-gradient(ellipse_at_82%_18%,#39388b,transparent_60%),linear-gradient(145deg,#101638,#242268_60%,#123f68)] text-white';

export function PanelTitle({icon: Icon, children}: {icon: LucideIcon; children: ReactNode}) {
  return <h2 className="flex items-center gap-3 text-lg font-bold tracking-tight">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-500/10 text-indigo-700 dark:bg-sky-400/10 dark:text-sky-300">
      <Icon size={20} aria-hidden="true"/>
    </span>
    {children}
  </h2>;
}

export function PageHeading({ icon: Icon, title, description, children }: {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-1 basis-72 items-start gap-3 sm:gap-4">
        <span className="holo-emblem grid size-11 shrink-0 place-items-center rounded-2xl text-white sm:size-12">
          <Icon size={23} aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          <p className={muted}>{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function ResumeHeading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="holo-emblem grid size-11 shrink-0 place-items-center rounded-2xl text-white">
        <History size={22} aria-hidden="true" />
      </span>
      <h1 className="text-xl font-bold tracking-tight">{children}</h1>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="holo-card space-y-3 rounded-2xl px-4 py-9 text-center">
      <Icon className="mx-auto text-indigo-600 dark:text-sky-300" size={30} aria-hidden="true" />
      <h2 className="text-lg font-bold">{title}</h2>
      <div className={'mx-auto max-w-lg space-y-4 ' + muted}>{children}</div>
    </div>
  );
}

/** Decorative illustration shared by the welcome panel, account header and dashboard. */
export function BookOrbit({className}: {className:string}) {
  const id = useId().replace(/:/g, '');
  const fill = (part:string) => 'url(#' + id + part + ')';
  return (
    <svg viewBox="0 0 420 320" aria-hidden="true" focusable="false" className={'pointer-events-none ' + className}>
      <defs>
        <radialGradient id={id+'light'}>
          <stop stopColor="#45ecff" stopOpacity=".75"/><stop offset=".48" stopColor="#579dff" stopOpacity=".4"/>
          <stop offset="1" stopColor="#6970ff" stopOpacity="0"/>
        </radialGradient>
        <linearGradient id={id+'page'} x2=".95" y2=".3">
          <stop stopColor="#baa4ff"/><stop offset=".24" stopColor="#eff5ff"/><stop offset=".77" stopColor="#afecff"/><stop offset="1" stopColor="#55b6fd"/>
        </linearGradient>
        <linearGradient id={id+'right'} x2=".92" y2="-.1">
          <stop stopColor="#7ab6ff"/><stop offset=".45" stopColor="#ebfaff"/><stop offset="1" stopColor="#e4caff"/>
        </linearGradient>
        <linearGradient id={id+'planet'} x1=".1" y1="0" x2=".7" y2="1">
          <stop stopColor="#fff8cb"/><stop offset=".42" stopColor="#ffad91"/><stop offset="1" stopColor="#de6ac2"/>
        </linearGradient>
        <path id={id+'star'} d="M0-11 Q1-1 9 0 Q1 1 0 11 Q-1 1-9 0 Q-1-1 0-11Z"/>
      </defs>
      <ellipse cx="210" cy="153" rx="192" ry="152" fill={fill('light')}/>
      <g fill="none" stroke="#b5d8ff" strokeWidth="1">
        <ellipse cx="209" cy="167" rx="197" ry="77" transform="rotate(-19 209 167)" opacity=".46"/>
        <ellipse cx="209" cy="167" rx="170" ry="95" transform="rotate(24 209 167)" opacity=".2" strokeDasharray="3 6"/>
        <path d="M145 108 L186 65 L213 102 L267 48" opacity=".65"/>
      </g>
      {[[145,108,3],[186,65,4],[213,102,3],[267,48,3],[73,98,2],[103,39,1.6],[307,220,2],[369,251,2],[320,44,1.8],[386,110,3],[43,246,2],[155,251,2],[259,289,2],[92,280,3],[52,148,1.5],[148,41,1.5],[235,19,1.8],[287,121,2],[30,192,3],[358,173,1.6]].map(([x,y,r]) =>
        <circle key={x} cx={x} cy={y} r={r} fill="#cbf9ff"/>)}
      <g transform="translate(330 91) rotate(-24)">
        <circle r="24" fill={fill('planet')}/>
        <path d="M-23 -4 C-64 -1 -37 7 0 7 S63 -1 23 -4" fill="none" stroke="#fff0c3" strokeWidth="3.5" strokeLinecap="round"/>
      </g>
      <g fill="#fff8c7">
        {[[87,130,.9],[187,65,1.3],[260,91,.7],[226,143,1.15],[353,220,.88],[119,251,.65],[54,65,.7]].map(([x,y,s]) =>
          <use key={x} href={'#'+id+'star'} transform={'translate('+x+' '+y+') scale('+s+')'}/>)}
      </g>
      <g transform="rotate(-7 210 203)" strokeLinejoin="round">
        <path d="M75 192 L191 258 Q210 279 229 258 L345 192 L309 136 L210 183 L111 136Z" fill="#4734ae" stroke="#9f98ff" strokeWidth="5"/>
        <path d="M87 187 Q155 200 210 252 Q265 200 333 187 L302 131 L210 173 L118 131Z" fill="#8f86ef" stroke="#aaddff" strokeWidth="6"/>
        <path d="M92 175 Q163 190 210 244 Q258 190 328 175 L302 123 L210 164 L118 123Z" fill="#7794eb" stroke="#e0eaff" strokeWidth="4"/>
        <path d="M210 240 Q172 188 94 165 L118 107 Q177 112 210 164Z" fill={fill('page')} stroke="#eefaff" strokeWidth="2"/>
        <path d="M210 240 Q248 188 326 165 L302 107 Q243 112 210 164Z" fill={fill('right')} stroke="#f6f6ff" strokeWidth="2"/>
        <path d="M210 231 Q196 174 146 120 Q189 130 210 164 Q228 122 277 117 Q232 158 210 231" fill="#fff" opacity=".54"/>
        <path d="M264 201 L274 231 L285 214 L301 215 L288 187Z" fill="#ff947b"/>
        <path d="M210 166 V238" stroke="#fff" strokeWidth="2"/>
      </g>
    </svg>
  );
}
