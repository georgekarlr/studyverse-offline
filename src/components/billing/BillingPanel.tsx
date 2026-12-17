import type { ReactNode } from 'react';
import { CalendarRange, ChevronDown, Clock3, CreditCard, LoaderCircle, QrCode, ReceiptText, RefreshCw } from 'lucide-react';
import type { Intent, Payment, Plan, SubscriptionPeriod } from '../../services/billingService';
import { Notice, PanelTitle, focus, link, muted, primary, secondary } from '../auth/AccountUi';

const money = (n: number, currency: string) => new Intl.NumberFormat('en-PH', {style:'currency',currency}).format(n / 100);
const date = (value: string) => new Date(value).toLocaleDateString(undefined, {dateStyle:'medium'});
const row = 'flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/20 py-3 text-sm';

function Status({value}: {value:string}) {
  const color = ['paid','active'].includes(value) ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-300' :
    ['pending','scheduled'].includes(value) ? 'bg-amber-500/10 text-amber-800 dark:text-amber-200' :
    'bg-slate-400/10 text-slate-700 dark:text-slate-200';
  return <span className={'rounded-full px-2.5 py-1 text-xs font-semibold capitalize ' + color}>
    {value.replaceAll('_',' ') || 'Awaiting verification'}
  </span>;
}

function HistorySection({label, icon, count, children}: {label:string; icon:ReactNode; count:number; children:ReactNode}) {
  return <details className="group min-w-0 px-5 sm:px-6">
    <summary className={'flex min-h-16 cursor-pointer list-none items-center gap-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden ' + focus}>
      {icon}<span className="min-w-0 flex-1">{label}</span>
      <span className="tabular-nums text-xs text-slate-600 dark:text-slate-300">{count}</span>
      <ChevronDown size={17} className="shrink-0 group-open:rotate-180" aria-hidden="true"/>
    </summary>
    <div className="pb-3">{children}</div>
  </details>;
}

interface BillingProps {
  eligible:boolean;
  plan:Plan | null;
  intent:Intent | null;
  reference:string;
  status:string;
  clock:number;
  deadline:number;
  cooldown:number;
  busy:boolean;
  checking:string;
  loading:boolean;
  ready:boolean;
  periods:SubscriptionPeriod[];
  history:Payment[];
  generate:() => void;
  load:() => void;
  verify:(id:string, manualCheck?:boolean) => void;
  closeCheckout:() => void;
}

export function BillingPanel({eligible,plan,intent,reference,status,clock,deadline,cooldown,busy,checking,
  loading,ready,periods,history,generate,load,verify,closeCheckout}: BillingProps) {
  const seconds = Math.max(0, Math.ceil((deadline-clock)/1000));
  const pending = status === 'pending';
  const hasQR = !!intent && seconds > 0 && pending;
  const expired = pending && !!deadline && clock >= deadline;
  const locked = busy || loading || !!checking;
  const current = !!reference && (!status || (pending && !expired));
  return <div className="min-w-0 space-y-4">
    <section className="holo-card min-w-0 space-y-4 rounded-2xl p-5 sm:p-6">
      <PanelTitle icon={CreditCard}>Membership plan</PanelTitle>
      {plan && <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{plan.name}</p>
          <p className={muted}>{plan.duration_months} {plan.duration_months === 1 ? 'month' : 'months'} of access</p>
        </div>
        <p className="font-display text-2xl font-bold tracking-tight tabular-nums">{money(plan.price_centavos,plan.currency)}</p>
      </div>}
      {loading && <p role="status" className={'flex items-center gap-2 ' + muted}>
        <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true"/>Loading membership details…
      </p>}
      {!loading && (!ready || !plan) && <div className="space-y-2">
        <p className={muted}>{ready ? 'Pricing is currently unavailable.' : 'Refresh your payment history before starting a new checkout.'}</p>
        <button className={secondary} type="button" disabled={locked} onClick={load}>
          <RefreshCw size={16} aria-hidden="true"/>Refresh billing details
        </button>
      </div>}
      {hasQR && intent && <div className="holo-card-subtle space-y-3 rounded-xl p-4 text-center">
        <p className="text-sm font-semibold">Scan with your payment app to pay {money(intent.amount_centavos,intent.currency)}</p>
        <img className="mx-auto aspect-square h-auto w-52 max-w-full rounded-xl bg-white object-contain p-2"
          src={intent.qr_image_data_url} alt="QR Ph payment code"/>
        <p className={'flex items-center justify-center gap-2 tabular-nums ' + muted}>
          <Clock3 size={15} aria-hidden="true"/>Expires in {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}
          {intent.paymongo_mode === 'test' && ' · Test mode'}
        </p>
      </div>}
      {reference && <div className="min-w-0 space-y-3 border-t border-slate-400/20 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Latest checkout</h3><Status value={status}/>
        </div>
        <p className={'break-all ' + muted}>Payment reference · {reference}</p>
        {expired && <Notice>This QR code has expired. If you paid, check the payment before starting another checkout.</Notice>}
        {pending && !expired && !hasQR && <Notice>A checkout is already in progress. Check its status before paying again.</Notice>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={secondary} disabled={locked} onClick={() => verify(reference)}>
            {checking === reference ? 'Checking…' : 'Check payment'}
          </button>
          <button type="button" disabled={locked || clock < cooldown} className={link + ' min-h-11 px-2 disabled:opacity-50'}
            onClick={() => verify(reference,true)}>
            Reconcile payment{clock < cooldown && ' (' + Math.ceil((cooldown-clock)/1000) + 's)'}
          </button>
          {status && !pending && status !== 'paid' &&
            <button type="button" className={link} disabled={locked} onClick={closeCheckout}>Dismiss checkout</button>}
        </div>
      </div>}
      {!current && ready && plan && <button type="button" className={primary + ' w-full'} disabled={locked} onClick={generate}>
        <QrCode size={18} aria-hidden="true"/>
        {busy ? 'Creating checkout…' : eligible ? 'Renew membership' : 'Subscribe with QR Ph'}
      </button>}
    </section>
    {ready && <section className="holo-card divide-y divide-slate-400/20 rounded-2xl" aria-label="Billing history">
      <HistorySection label="Subscription periods" count={periods.length} icon={<CalendarRange size={18} aria-hidden="true"/>}>
        {periods.length === 0 && <p className={muted}>No confirmed membership periods yet.</p>}
        {periods.map(p => <div key={p.id} className={row}>
          <span>{date(p.starts_at)} – {date(p.ends_at)}</span><Status value={p.status}/>
        </div>)}
      </HistorySection>
      <HistorySection label="Payment history" count={history.length} icon={<ReceiptText size={18} aria-hidden="true"/>}>
        {history.length === 0 && <p className={muted}>No membership payments yet.</p>}
        {history.map(p => <div key={p.id} className={row}>
          <div className="mr-auto"><p className="font-semibold tabular-nums">{money(p.amount_centavos,p.currency)}</p>
            <p className={muted}>{date(p.created_at)}</p></div>
          <Status value={p.status}/>
          <button type="button" className={link + ' min-h-11 px-2 disabled:opacity-60'} disabled={locked}
            aria-label={'Verify payment of ' + money(p.amount_centavos,p.currency) + ' on ' + date(p.created_at)}
            onClick={() => verify(p.id)}>{checking === p.id ? 'Checking…' : 'Verify'}</button>
        </div>)}
      </HistorySection>
    </section>}
  </div>;
}
