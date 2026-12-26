import { createContext, useContext, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import type { CanonicalStudyItem, StudyIllustration } from '../../types/study';
import type { StudyRepository } from '../../persistence/repository';
import { MAX_IMAGE_BYTES, checkStudyImage, verifyDecode } from '../../engine/studyImages';
import { LocalStudyImage } from '../player/LocalStudyImage';

type Target = { part: 'question' | 'back' } |
  { part: 'options' | 'choices' | 'left' | 'right'; id: string };

type Editor = {
  repo: StudyRepository;
  setId: string;
  update: (target: Target, value: StudyIllustration) => void;
};
export const StudyImageEditor = createContext<Editor | null>(null);

function replaceImage<T extends StudyIllustration>(original: T, value: StudyIllustration): T {
  const result = { ...original };
  delete result.image_asset_id;
  delete result.image_alt;
  delete result.image_local;
  return Object.assign(result, value);
}

// Apply the completed file read to the latest item by ID, even if the user
// has reordered the choices or edited the text while the image was decoding.
export function setItemImage(item: CanonicalStudyItem, target: Target, value: StudyIllustration): CanonicalStudyItem {
  const { part } = target;
  if (part === 'question') return { ...item, content: replaceImage(item.content, value) } as CanonicalStudyItem;
  if (part === 'back') {
    if (item.item_type !== 'flashcard') return item;
    return { ...item, content: { ...item.content, back_image: value.image_asset_id ? value : undefined } };
  }
  if (!('id' in target) || !(part in item.content)) return item;
  const rows = (item.content as Partial<Record<typeof part, (StudyIllustration & { id: string })[]>>)[part];
  if (!rows?.some(row => row.id === target.id)) return item;
  const next = rows.map(row => row.id === target.id ? replaceImage(row, value) : row);
  return { ...item, content: { ...item.content, [part]: next } } as CanonicalStudyItem;
}

export function StudyImageField({ target, value = {}, label }: {
  target: Target; value?: StudyIllustration; label: string;
}) {
  const editor = useContext(StudyImageEditor);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!editor) return null;
  const { repo, setId, update } = editor;

  async function attach(file: File) {
    setBusy(true);
    setError('');
    try {
      const mime = file.type;
      if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp') {
        throw new Error('Choose a PNG, JPEG or WebP image.');
      }
      if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error('Choose an image up to 25 MiB.');
      const image = { id: crypto.randomUUID(), mime, bytes: new Uint8Array(await file.arrayBuffer()) } as const;
      checkStudyImage(image);
      await verifyDecode(file);
      if (!input.current) return;
      const id = await repo.addStudyImage(setId, image);
      if (input.current) update(target, { image_asset_id: id, image_local: true });
    } catch (reason) {
      setError(reason instanceof Error && reason.name === 'Error' ? reason.message : 'Unable to save the image. Check device storage.');
    } finally {
      setBusy(false);
    }
  }

  const attached = Boolean(value.image_asset_id);
  return <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-xs">
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) void attach(file);
    }} />
    {attached && <div className="w-20"><LocalStudyImage repo={repo} setId={setId} content={value} compact /></div>}
    <button type="button" disabled={busy} onClick={() => input.current?.click()}
      aria-label={(attached ? 'Replace image for ' : 'Add image for ') + label}
      className="inline-flex min-h-9 items-center gap-1 rounded-lg px-1 font-semibold text-indigo-700 hover:underline dark:text-sky-300">
      <ImagePlus size={15} aria-hidden="true" />{busy ? 'Saving…' : attached ? 'Replace' : 'Add image'}
    </button>
    {attached && <>
      <button type="button" disabled={busy} aria-label={'Remove image from ' + label}
        onClick={() => { setError(''); update(target, {}); }}
        className="inline-flex min-h-9 items-center gap-1 rounded-lg text-rose-600 dark:text-rose-300">
        <X size={15} aria-hidden="true" /> Remove
      </button>
      <input className="holo-input w-full min-w-0 rounded-lg px-2 py-1.5" maxLength={240} disabled={busy}
        placeholder="Image description (optional)" aria-label={'Image description for ' + label}
        value={value.image_alt ?? ''} onChange={event => update(target, {
          image_asset_id: value.image_asset_id, image_local: value.image_local, image_alt: event.target.value,
        })}/>
    </>}
    {error && <p className="w-full text-rose-600 dark:text-rose-300" role="alert">{error}</p>}
  </div>;
}
