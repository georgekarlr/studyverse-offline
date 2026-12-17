import {useState} from 'react';

type TransferPanelProps = {
  direction: 'Upload' | 'Download';
  game: string;
  progress: {done: number; total: number} | null;
  onPause: () => void;
};

function formatBytes(bytes: number) {
  return bytes < 1048576 ? bytes.toLocaleString() + ' bytes' : (bytes / 1048576).toFixed(2) + ' MiB';
}

/** Mount only for one active transfer. A full byte count still requires a commit receipt. */
export function MarketplaceTransferPanel({direction, game, progress, onPause}: TransferPanelProps) {
  const [pausing, setPausing] = useState(false);
  const finalizing = progress !== null && progress.done === progress.total;
  const label = direction + ' ' + game;
  const status = pausing ? 'Pausing…'
    : finalizing ? 'Finishing ' + direction.toLowerCase() + '…'
    : progress ? direction + ' in progress' : 'Starting ' + direction.toLowerCase() + '…';

  return (
    <div className="holo-card-subtle min-w-0 space-y-2 rounded-xl p-3">
      <p className="break-words text-sm font-semibold">{game}</p>
      <progress className="w-full" aria-label={label} value={progress?.done} max={progress?.total}/>
      <p className="text-xs" role="status">{status}</p>
      {progress && <p className="text-xs">
        {formatBytes(progress.done)} / {formatBytes(progress.total)}
        {direction === 'Upload' ? ' acknowledged' : ' stored'}
      </p>}
      {!finalizing && <button type="button" disabled={pausing} aria-label={'Pause Transfer for ' + game}
        className="holo-btn-secondary rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50"
        onClick={() => {
          if (pausing) return;
          setPausing(true);
          onPause();
        }}>
        {pausing ? 'Pausing…' : 'Pause Transfer'}
      </button>}
    </div>
  );
}
