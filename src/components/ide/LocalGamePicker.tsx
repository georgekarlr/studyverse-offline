import { useId, useState } from 'react';
import { Search } from 'lucide-react';
import { getGameIntegrationDescriptor, type GameIntegrationType } from '../../engine/gameIntegrationTypes';
import type { PublicationSummary } from '../../marketplace/api';
import { isPublicationSource } from '../../marketplace/publicationPreparation';
import type { StudyRepository } from '../../persistence/repository';
import type { GameModuleRecord } from '../../types/study';
import { TopLayerDialog } from '../ui/TopLayerDialog';

interface Props {
  repo: StudyRepository;
  category: GameIntegrationType;
  publication?: PublicationSummary;
  onSelect: (game: GameModuleRecord) => void;
  onClose: () => void;
}

export function LocalGamePicker({ repo, category, publication, onSelect, onClose }: Props) {
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('');
  // Read saved projects only when the picker opens. Preparation checks the save token again.
  const [games] = useState(() => repo.getGameModuleCatalog().modules
    .filter(game => game.game_type === category && (!publication || publication.category === category) && isPublicationSource(repo, game))
    .sort((a, b) => a.name.localeCompare(b.name)));
  const search = query.trim().toLowerCase();
  const visible = games.filter(game => game.name.toLowerCase().includes(search));
  const selected = visible.find(game => game.id === selectedId);

  return (
    <TopLayerDialog titleId={titleId} onCancel={onClose}>
      <div className="holo-card flex max-h-[85dvh] flex-col gap-4 rounded-2xl p-5 [overflow-wrap:anywhere]">
        <div>
          <h2 id={titleId} className="text-lg font-semibold">Choose a local game</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {publication
              ? <>Choose a saved game in {getGameIntegrationDescriptor(publication.category).label} to update <strong>{publication.metadata.title}</strong>.</>
              : <>Choose an editable game saved in {getGameIntegrationDescriptor(category).label}. You can prepare and Live Test it before publishing.</>}
          </p>
        </div>
        {games.length > 0 && (
          <label className="holo-card-subtle flex items-center gap-2 rounded-xl px-3 py-2 focus-within:ring-2 focus-within:ring-sky-500">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="Search local games" placeholder="Search local games"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none" value={query}
              onChange={event => setQuery(event.target.value)} />
          </label>
        )}
        <div className="min-h-0 space-y-2 overflow-y-auto p-1" role="radiogroup" aria-label="Saved local games">
          {visible.map(game => (
            <label key={game.id} className={'flex cursor-pointer items-center gap-3 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-sky-500 ' +
              (selectedId === game.id ? 'border-indigo-500 bg-indigo-500/10' : 'border-slate-400/30 hover:bg-indigo-500/5')}>
              <input type="radio" className="size-4 shrink-0 accent-indigo-600" name={titleId} checked={game.id === selectedId}
                onChange={() => setSelectedId(game.id)} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{game.name}</span>
                <span className="block text-xs text-slate-600 dark:text-slate-300">{getGameIntegrationDescriptor(game.game_type).label} · Saved {new Date(game.updated_at).toLocaleString()}</span>
              </span>
            </label>
          ))}
          {!visible.length && <p role="status" className="text-sm">{games.length ? 'No matching local games.' :
            'Save an editable Vanilla project in this category first. Built-in games and downloaded copies cannot be submitted.'}</p>}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="holo-btn-secondary rounded-xl px-4 py-2 text-sm" onClick={onClose}>Cancel</button>
          <button type="button" className="holo-btn-primary rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
            disabled={!selected} onClick={() => selected && onSelect(selected)}>Continue</button>
        </div>
      </div>
    </TopLayerDialog>
  );
}
