import React from 'react';
import { ChevronDown } from 'lucide-react';

interface Props {
  label: string;
  games: readonly { id: string; name: string; bundle_name?: string | null }[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
  showBundle?: boolean;
  className?: string;
}

/** Keep native keyboard and mobile pickers, but let the selected title wrap. */
export function GameTitleSelect({label, games, value, onChange, disabled, showBundle, className = ''}: Props) {
  const title = (game: Props['games'][number]) =>
    game.id === 'standard' ? 'Study Standard' :
      showBundle && game.bundle_name ? game.name + ' (' + game.bundle_name + ')' : game.name;
  const selected = games.find(game => game.id === value);
  return (
    <span className={`holo-input relative inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-slate-900 dark:text-slate-100 focus-within:outline focus-within:outline-2 focus-within:outline-sky-500 ${disabled ? 'opacity-50' : ''} ${className}`}>
      <span aria-hidden="true" className="min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere]">
        {selected ? title(selected) : 'Choose a game'}
      </span>
      <ChevronDown aria-hidden="true" size={15} className="shrink-0" />
      <select aria-label={label} disabled={disabled} value={selected?.id ?? ''}
        onChange={event => onChange(event.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default">
        {!selected && <option value="" disabled>Choose a game</option>}
        {games.map(game => <option key={game.id} value={game.id}>{title(game)}</option>)}
      </select>
    </span>
  );
}
