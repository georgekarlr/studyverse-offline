import { useEffect, useId, useState } from 'react';
import type { StudyRepository } from '../../persistence/repository';
import type { StudyIllustration } from '../../types/study';
import { TopLayerDialog } from '../ui/TopLayerDialog';
import { secondary } from '../ui/WorkspaceUi';

type Props = { repo: StudyRepository; setId: string; content: StudyIllustration };

export function LocalStudyImage({ repo, setId, content }: Props) {
  const asset = content.image_asset_id;
  if (!asset) return null;
  return <Illustration key={setId + ':' + asset} repo={repo} setId={setId} asset={asset}
    alt={content.image_alt?.trim() || 'Study illustration'} />;
}

function Illustration({ repo, setId, asset, alt }: Omit<Props, 'content'> & { asset: string; alt: string }) {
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
  if (src === null) return <p role="alert">Image unavailable. Get this set again while online.</p>;
  if (!src) return <p role="status">Opening image…</p>;
  return <>
    <button type="button" aria-haspopup="dialog" aria-label={'Enlarge image · ' + alt}
      className="mx-auto block max-w-full cursor-zoom-in rounded-xl focus-visible:outline-2 focus-visible:outline-indigo-500"
      onClick={() => setExpanded(true)}>
      <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setSrc(null)}
        className="mx-auto max-h-[40dvh] max-w-full rounded-xl object-contain"/>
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
