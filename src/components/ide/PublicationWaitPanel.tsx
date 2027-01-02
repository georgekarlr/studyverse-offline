import {useEffect, useState} from 'react';
import type {PublicationWait} from '../../marketplace/publicationWait';

function RetryCountdown({retryAt}: {retryAt: number}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));
  return <span role="timer">{seconds ? `Retrying in ${seconds}s` : 'Checking availability…'}</span>;
}

export function PublicationWaitPanel({wait, pause, online}: {
  wait: PublicationWait; pause: () => void; online: boolean;
}) {
  const {blocker, retryAt, retryNow} = wait;
  const game = blocker?.title ? <bdi className="font-semibold">{blocker.title}</bdi> : 'another game';
  const storage = blocker?.reason === 'storage' || blocker?.reason === 'provider';
  return (
    <div className="holo-card-subtle min-w-0 space-y-2 rounded-xl p-4 text-sm">
      <p role="status" className="break-words">
        {blocker?.reason === 'storage' ? <>Waiting for {game} to free temporary storage.</>
          : blocker?.reason === 'provider' ? <>A storage operation for {game} is still pending.</>
          : blocker?.reason === 'finishing' ? <>Finishing the upload for {game}.</>
          : blocker?.reason === 'paused' ? <>The upload for {game} is paused.</>
          : <>Waiting for the upload of {game}.</>}
      </p>
      {!storage && <p>Only one game can upload at a time. If interrupted, resume or cancel it in the original project.</p>}
      <p className="text-xs tabular-nums">{retryAt === null ? 'Checking availability…'
        : <RetryCountdown key={retryAt} retryAt={retryAt}/>}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="holo-btn-primary rounded-xl px-3 py-2 font-semibold disabled:opacity-50"
          disabled={!retryNow || !online} onClick={() => retryNow?.()}>Retry now</button>
        <button type="button" className="holo-btn-secondary rounded-xl px-3 py-2 font-medium"
          onClick={pause}>Pause waiting</button>
      </div>
    </div>
  );
}
