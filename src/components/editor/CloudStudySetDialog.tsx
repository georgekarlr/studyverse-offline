import type { StudyRepository } from '../../persistence/repository';
import { referencedImages } from '../../persistence/studyImages';
import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, CloudUpload, Globe2, LockKeyhole, X } from 'lucide-react';
import { ZodError } from 'zod';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { StudySetWithItems } from '../../types/study';
import { categories, formatPrice, priceInCentavos, type Options } from '../../services/studyCloudModel';
import { cloudLink, submitCloudSet, type CloudLink } from '../../services/studyCloudSync';
import { openUpdate, reviewUpdate, saveUpdate } from '../../services/studySetRevisions';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { muted, primary, secondary } from '../ui/WorkspaceUi';

const input = 'holo-input mt-1 min-h-11 w-full rounded-xl px-3 text-sm';
const initial: Options = { category: 'General', paid: false, price: '' };

function optionsFrom(meta: CloudLink['metadata']): Options {
  return { category: meta.category, paid: meta.access_mode === 'purchase',
    price: meta.price_centavos ? (meta.price_centavos / 100).toFixed(2) : '' };
}

function CloudPricing({ options, change }: { options: Options; change: (value: Options) => void }) {
  return <>
    <label className="block text-sm font-semibold">Category
      <select className={input} value={options.category}
        onChange={e => change({ ...options, category: categories[e.target.selectedIndex] })}>
        {categories.map(category => <option key={category}>{category}</option>)}
      </select>
    </label>
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">Pricing when published</legend>
      <div className="grid grid-cols-2 gap-2">
        {[false, true].map(paid => <button key={String(paid)} type="button" aria-pressed={options.paid === paid}
          className={options.paid === paid ? primary : secondary} onClick={() => change({ ...options, paid })}>
          {paid ? 'Paid' : 'Free'}
        </button>)}
      </div>
      {options.paid && <div className="mt-3 space-y-1">
        <label className="block text-sm font-semibold">Price in Philippine pesos
          <input inputMode="decimal" className={input} value={options.price} placeholder="99.00"
            onChange={e => change({ ...options, price: e.target.value })} />
        </label>
        <p className={muted}>₱1 to ₱1,000,000, up to two decimal places. Publishing requires a verified seller account.</p>
      </div>}
    </fieldset>
  </>;
}

interface Props {
  repo: StudyRepository;
  owner: string;
  source: StudySetWithItems;
  onClose: () => void;
}

export function CloudStudySetDialog({ repo, owner, source, onClose }: Props) {
  const imageCount = referencedImages(source.items.map(row => row.data)).length;
  const titleId = useId();
  const online = useOnlineStatus();
  const [link, setLink] = useState<CloudLink | null>();
  const [options, setOptions] = useState(initial);
  const [step, setStep] = useState<'edit' | 'saved' | 'review' | 'published'>('edit');
  const [separate, setSeparate] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const busy = !!progress;

  useEffect(() => {
    let active = true;
    cloudLink(owner, source.id).then(saved => {
      if (!active) return;
      setLink(saved);
      if (saved) setOptions(optionsFrom(saved.metadata));
      if (saved?.published) setStep('published');
    }).catch(() => { if (active) setError('Unable to read your cloud save information. Reopen this set before retrying.'); });
    return () => { active = false; request.current?.abort(); };
  }, [owner, source.id]);

  const published = step === 'published';
  const review = step === 'review';
  const updating = !published && !separate && !!link?.published && !!link.revision;
  const revision = updating ? link?.revision : undefined;
  const meta = revision?.metadata ?? link?.metadata;
  const editing = step === 'edit';
  const validPrice = !options.paid || !!priceInCentavos(options.price);

  async function submit(action: 'open' | 'save' | 'review' | 'publish') {
    if (request.current || !online || link === undefined) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress({ open: 'Opening the private update…', save: 'Saving draft…',
      review: 'Checking the update…', publish: 'Publishing…' }[action]);
    setError('');
    const signal = controller.signal;
    try {
      let result: CloudLink;
      if (action === 'open' && link) {
        result = await openUpdate(owner, source, link, signal);
      } else if (updating && link) {
        result = action === 'save' ? await saveUpdate(repo, owner, source, link, options, signal, setProgress)
          : await reviewUpdate(owner, source.id, link, signal, action === 'publish');
      } else {
        result = await submitCloudSet(repo, owner, source, link,
          action === 'publish' ? { kind: 'publish' } : { kind: 'save', options, separate }, signal, setProgress);
      }
      if (signal.aborted) return;
      setLink(result);
      setSeparate(false);
      setOptions(optionsFrom(result.revision?.metadata ?? result.metadata));
      setStep(action === 'open' ? 'edit' : action === 'review' ? 'review'
        : result.published && !result.revision ? 'published' : 'saved');
    } catch (reason) {
      if (controller.signal.aborted) return;
      // Recover the receipt for the last attempted batch, including an uncertain response.
      const saved = await cloudLink(owner, source.id).catch(() => undefined);
      if (controller.signal.aborted) return;
      setLink(saved);
      if (saved?.metadata.slug !== link?.metadata.slug) setSeparate(false);
      // A failed review invalidates confirmation. A retry must first reload the saved versions.
      if (saved?.published && !separate && (action === 'open' || !saved.revision || saved.pendingRevision)) {
        setOptions(optionsFrom(saved.metadata));
        setStep('published');
      } else setStep('edit');
      setError(reason instanceof TypeError || reason instanceof DOMException || reason instanceof ZodError
        ? 'Cloud status could not be confirmed. Check your connection and retry the same save.'
        : reason instanceof Error ? reason.message : 'Unable to confirm the cloud update.');
    } finally {
      if (!controller.signal.aborted) setProgress('');
      request.current = null;
    }
  }

  const heading = published ? 'Published' : review ? (updating ? 'Review update' : 'Review publication')
    : editing ? (updating ? 'Update published set' : 'Save to Cloud') : updating ? 'Private update saved' : 'Private draft saved';
  return <TopLayerDialog titleId={titleId} onCancel={onClose} busy={busy}>
    <section className="holo-card max-h-[85dvh] space-y-4 overflow-y-auto rounded-2xl p-5 text-slate-900 dark:text-slate-100">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 id={titleId} className="text-xl font-bold">{heading}</h2>
          <p className={'mt-1 break-words ' + muted}>{published ? meta?.title : source.title}
            {!published && ' · ' + source.items.length + (source.items.length === 1 ? ' item' : ' items')}
            {!published && imageCount > 0 && ' · ' + imageCount + (imageCount === 1 ? ' image' : ' images')}</p>
        </div>
        <button type="button" className={secondary} disabled={busy} onClick={onClose} aria-label="Close"><X size={18}/></button>
      </header>
      {link === undefined && !error && <p role="status">Loading cloud save information…</p>}
      {link !== undefined && editing && <>
        <div className="holo-card-subtle space-y-1 rounded-xl p-4">
          <p className="flex items-center gap-2 font-semibold"><LockKeyhole size={17}/>{revision ? 'Private update for version ' + (revision.base + 1) : link && !separate ? 'Update private draft' : 'New private draft'}</p>
          <p className={muted}>{revision
            ? 'Save these local edits, including item removals, to your private update. Version ' + revision.base + ' stays live until you publish.'
            : link && !separate
            ? 'Save the current local details, questions and answers to this draft. This replaces earlier draft items, including ones removed locally.'
            : 'Save the set and answer keys privately. Review the listing and publish only when ready.'}</p>
          {imageCount > 0 && <p className={muted}>New images count toward your cloud storage. Stay connected until saved.</p>}
          <p className={muted}>A working copy stays on your device. Tags and study history stay local.</p>
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          {link && !link.published && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={separate} onChange={e => { setSeparate(e.target.checked); setError(''); }}/>
            Save as a separate draft and keep the previous cloud copy
          </label>}
          <CloudPricing options={options} change={value => { setOptions(value); setError(''); }}/>
        </fieldset>
      </>}
      {!editing && meta && <div className="holo-card-subtle space-y-3 rounded-xl p-4">
        <p className="flex items-center gap-2 text-sm font-semibold">
          {review ? <Globe2 size={18}/> : <CheckCircle2 size={18}/>}
          {meta.category} · {meta.price_centavos ? formatPrice(meta.price_centavos) : 'Free'}
        </p>
        {meta.subject && <p className="break-words font-medium">{meta.subject}</p>}
        {meta.description && <p className={'whitespace-pre-wrap break-words ' + muted}>{meta.description}</p>}
        {revision && <div className="space-y-1 border-t border-slate-400/20 pt-3 text-sm">
          <p className="font-semibold">Version {revision.base} → {revision.base + 1} · {revision.metadata.visibility === 'unlisted' ? 'Unlisted' : 'Public'}</p>
          {link?.metadata.title !== revision.metadata.title && <p className="break-words">Current title · {link?.metadata.title}</p>}
          <p>Current price · {link?.metadata.price_centavos ? formatPrice(link.metadata.price_centavos) : 'Free'}</p>
          <p>Updated price · {revision.metadata.price_centavos ? formatPrice(revision.metadata.price_centavos) : 'Free'}</p>
          {link?.metadata.access_mode === 'purchase' && revision.metadata.access_mode === 'free' &&
            <p className="font-semibold">Publishing this update will make the paid set free.</p>}
          {link?.metadata.access_mode === 'free' && revision.metadata.access_mode === 'purchase' &&
            <p className="font-semibold">Publishing this update will require a purchase for new learners.</p>}
        </div>}
        <p className={muted}>{published
          ? (link?.core ? 'Version ' + link.core + ' is published. ' : '') +
            'Update this set through a private draft. New Separate Draft creates a different set.'
          : revision ? (review ? 'Publishing makes this version live under the same study set ID. The previous version remains in history.'
            : 'This update is private. Review it before publishing or keep it for later.')
          : review ? 'The listing will be public on StudyVerse. ' + (meta.access_mode === 'purchase'
            ? 'Learners must purchase access at the price above.' : 'Learners can study it for free.') +
            ' Future edits use a private update draft. Check that you have permission to share this material.'
          : 'Only you can access this draft. Close to keep it private, or review the listing to publish it.'}</p>
      </div>}
      {!online && <p role="status" className={muted}>Your local set is saved. Reconnect to use Cloud.</p>}
      {error && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-300">{error} Your local copy is safe.</p>}
      {busy && <p role="status" className={muted}>{progress}</p>}
      <footer className="flex flex-wrap justify-end gap-2">
        {editing && <button type="button" className={primary} disabled={busy || !online || link === undefined || !validPrice}
          onClick={() => void submit('save')}><CloudUpload size={17}/>{updating ? 'Save Update Draft' : link && !separate ? 'Update Cloud Draft' : 'Save Cloud Draft'}</button>}
        {step === 'saved' && <>
          <button type="button" className={secondary} disabled={busy} onClick={onClose}>Keep Private</button>
          <button type="button" className={primary} disabled={busy || !online}
            onClick={() => updating ? void submit('review') : setStep('review')}>{updating ? 'Review Update' : 'Review & Publish'}</button>
        </>}
        {review && <>
          <button type="button" className={secondary} disabled={busy} onClick={() => setStep('edit')}>Back to Details</button>
          <button type="button" className={primary} disabled={busy || !online} onClick={() => void submit('publish')}>
            <Globe2 size={17}/>{updating ? 'Publish Update' : meta?.price_centavos ? 'Publish for ' + formatPrice(meta.price_centavos) : 'Publish for Free'}
          </button>
        </>}
        {published && <>
          <button type="button" className={secondary} disabled={busy} onClick={onClose}>Done</button>
          <button type="button" className={secondary} disabled={busy}
            onClick={() => { setError(''); setSeparate(true); setStep('edit'); }}>New Separate Draft</button>
          <button type="button" className={primary} disabled={busy || !online} onClick={() => void submit('open')}>
            {link?.revision ? 'Resume Update' : 'Update Published Set'}
          </button>
        </>}
      </footer>
    </section>
  </TopLayerDialog>;
}
