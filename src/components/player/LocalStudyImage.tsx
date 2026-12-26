import { imageParts, visualLabel } from '../../engine/studyImages';
import { useEffect, useId, useState } from 'react';
import type { StudyRepository } from '../../persistence/repository';
import type { StudyIllustration, CanonicalStudyItem, ChoiceOption, MatchingEntry } from '../../types/study';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { secondary } from '../ui/WorkspaceUi';

type Props = { repo: StudyRepository; setId: string; content: StudyIllustration; compact?: boolean; inline?: boolean };

export function LocalStudyImage({ repo, setId, content, compact, inline }: Props) {
  const asset = content.image_asset_id;
  if (!asset) return null;
  return <Illustration key={setId + ':' + asset} repo={repo} setId={setId} asset={asset} compact={compact} inline={inline}
    alt={content.image_alt?.trim() || 'Study illustration'} />;
}

function Illustration({ repo, setId, asset, alt, compact, inline }: Omit<Props, 'content'> & { asset: string; alt: string }) {
  const [src, setSrc] = useState<string | null>();
  const [expanded, setExpanded] = useState(false);
  const title = useId();
  useEffect(() => {
    try {
      const { bytes, mime } = repo.getStudyImage(setId, asset);
      const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime }));
      setSrc(url);
      return () => URL.revokeObjectURL(url);
    } catch { setSrc(null); }
  }, [repo, setId, asset]);
  if (src === null) return <span role="alert">Image unavailable. Restore this set or replace the image.</span>;
  if (!src) return <span role="status">Opening image…</span>;
  const picture = <img src={src} alt={alt} loading="lazy" draggable={false} decoding="async" onError={() => setSrc(null)}
    className={'mx-auto max-w-full rounded-xl object-contain ' + (compact ? 'max-h-36' : 'max-h-[40dvh]')} />;
  if (inline) return picture;
  return <>
    <button type="button" aria-haspopup="dialog" aria-label={'Enlarge image · ' + alt}
      className="mx-auto block max-w-full cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-indigo-500"
      onClick={() => setExpanded(true)}>
      {picture}
    </button>
    {expanded && <TopLayerDialog titleId={title} onCancel={() => setExpanded(false)}>
      <div className="holo-card space-y-3 rounded-2xl p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id={title} className="break-words text-sm font-semibold">{alt}</h2>
          <button type="button" className={secondary} onClick={() => setExpanded(false)}>Close</button>
        </div>
        <div className="max-h-[70dvh] overflow-auto rounded-xl">
          <img src={src} alt={alt} className="mx-auto max-w-none"/>
        </div>
      </div>
    </TopLayerDialog>}
  </>;
}

// Custom games receive only public labels. Keep the pictures in the host menu
// and sort each group independently so the display does not expose a solution.
type GalleryProps = Pick<Props, 'repo' | 'setId'> & {
  item: CanonicalStudyItem;
  choicesOnly?: boolean;
  showAnswer?: boolean;
};

export function PictureReview(props: GalleryProps) {
  const [open, setOpen] = useState(false);
  const parts = imageParts(props.item.content);
  if (!(props.choicesOnly ? parts.slice(1) : parts).some(part => part.image_asset_id)) return null;
  return <div className="space-y-2">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
      className="min-h-9 text-sm font-semibold text-indigo-700 hover:underline dark:text-sky-300">
      {open ? 'Hide images' : props.choicesOnly ? 'Enlarge choice images' : 'Review images'}
    </button>
    {open && <SessionPictures {...props} />}
  </div>;
}

export function SessionPictures({ repo, setId, item, choicesOnly, showAnswer = true }: GalleryProps) {
  function group(rows: ChoiceOption[] | MatchingEntry[], heading: string) {
    const pictures = rows.filter(row => row.image_asset_id)
      .sort((a,b) => a.image_asset_id!.localeCompare(b.image_asset_id!));
    if (!pictures.length) return null;
    return <section className="space-y-2">
      <h3 className="text-sm font-semibold">{heading}</h3>
      <div className="grid grid-cols-2 gap-2">
        {pictures.map(row => <figure key={row.id}>
          <LocalStudyImage repo={repo} setId={setId} content={row} compact />
          <figcaption className="break-words text-center text-xs">{visualLabel<ChoiceOption | MatchingEntry>(row, rows)}</figcaption>
        </figure>)}
      </div>
    </section>;
  }
  const c = item.content;
  return <>
    {!choicesOnly && <LocalStudyImage repo={repo} setId={setId} content={c} />}
    {'options' in c && group(c.options, 'Choices')}
    {'left' in c && group(c.left, 'Left')}
    {'right' in c && group(c.right, 'Right')}
    {'choices' in c && group(c.choices, 'Steps')}
    {showAnswer && 'back_image' in c && c.back_image?.image_asset_id && <details>
      <summary className="cursor-pointer text-sm font-semibold">Reveal answer image</summary>
      <LocalStudyImage repo={repo} setId={setId} content={c.back_image} />
    </details>}
  </>;
}
