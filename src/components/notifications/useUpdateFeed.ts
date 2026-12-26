import {useEffect, useRef, useState} from 'react';
import {useAuth} from '../../auth/AuthProvider';
import {useOnlineStatus, usePwaStatus} from '../../hooks/useOnlineStatus';
import type {StudyRepository} from '../../persistence/repository';
import {gameModeActive} from '../../runtime/gameMode';
import {marketplaceUiEnabled} from '../../marketplace/releasePolicy';
import {gameUpdates, type GameUpdate} from '../../marketplace/gameUpdates';
import {collectMarketplaceItems, ownedGamesChanged} from '../../marketplace/metadataPages';
import {checkOfflinePackages, packageStatusChanged} from '../../pwa/offlineGamePackages';

type Packages = Awaited<ReturnType<typeof checkOfflinePackages>>;
const interval = 15 * 60_000;

export function useUpdateFeed(repo: StudyRepository, owner: string, open: boolean) {
  const auth = useAuth();
  const online = useOnlineStatus();
  const pwa = usePwaStatus();
  const verified = online && auth.mode === 'online' && auth.verificationStatus === 'verified';
  const packageReady = pwa.offlineReady && !!pwa.runningBuildId && pwa.runningBuildId === pwa.activeWorkerBuildId;
  const [games,setGames] = useState<GameUpdate[]>([]);
  const [packages,setPackages] = useState<Packages>();
  const [packageCheck,setPackageCheck] = useState(0);
  const [failed,setFailed] = useState(false);
  const [checking,setChecking] = useState(false);
  const check = useRef<() => void>(()=>{});
  const lastCheck = useRef(0);
  const lastVerified = useRef(false);
  const lastRepo = useRef(repo);

  useEffect(() => {
    if (!packageReady) { setPackages(undefined); return; }
    let sequence = 0;
    const inspect = () => {
      if (document.hidden || gameModeActive()) return;
      const id = ++sequence;
      void checkOfflinePackages().then(status => {
        if (id === sequence) setPackages(status);
      }).catch(() => { if (id === sequence) setPackages(undefined); });
    };
    inspect();
    window.addEventListener(packageStatusChanged,inspect);
    window.addEventListener('sv-game-mode-end',inspect);
    document.addEventListener('visibilitychange',inspect);
    return () => {
      sequence++;
      window.removeEventListener(packageStatusChanged,inspect);
      window.removeEventListener('sv-game-mode-end',inspect);
      document.removeEventListener('visibilitychange',inspect);
    };
  },[packageReady,pwa.activeWorkerBuildId,open,packageCheck]);

  useEffect(() => {
    if (!marketplaceUiEnabled()) return;
    let disposed = false;
    let active: AbortController | undefined;
    if (repo !== lastRepo.current) {
      lastRepo.current = repo;
      lastCheck.current = 0;
      setGames([]);
    }
    if (verified && !lastVerified.current) lastCheck.current = 0;
    lastVerified.current = verified;

    function cancel(){
      if (active) { active.abort(); active = undefined; lastCheck.current = 0; }
      if (!disposed) setChecking(false);
    }
    async function refresh(mode: 'auto' | 'local' | 'manual'){
      if (disposed || document.hidden || gameModeActive()) return;
      if (active && mode !== 'local') return;
      cancel();
      const controller = new AbortController();
      active = controller;
      const {signal} = controller;
      const remote = verified && mode !== 'local' &&
        (mode === 'manual' || Date.now() - lastCheck.current >= interval);
      try {
        const local = await repo.openMarketplaceLocalStore(owner);
        if (signal.aborted) return;
        const installed = local.listInstallations();
        const cached = local.readOwned()?.items ?? [];
        const intents = local.listDownloadIntents();
        const hasGames = installed.length > 0 || cached.some(g => g.accessKind === 'paid' && !g.removed);
        if (mode === 'local' || !verified || !hasGames || lastCheck.current === 0) {
          setGames(gameUpdates(owner,cached,installed,intents));
        }
        if (!hasGames) { lastCheck.current = Date.now(); setFailed(false); return; }
        if (!remote) return;
        setChecking(true);
        lastCheck.current = Date.now();
        // Metadata only. Never swap the launch authorization cache, start a
        // transfer or run library cleanup in the background.
        const {createMarketplaceApi} = await import('../../marketplace/api');
        const api = createMarketplaceApi(owner);
        const rows = await collectMarketplaceItems(cursor => api.owned(cursor,signal), () => {
          signal.throwIfAborted();
          local.assertWorkspaceCurrent();
        });
        if (signal.aborted) return;
        setGames(gameUpdates(owner,rows,local.listInstallations(),local.listDownloadIntents()));
        setFailed(false);
      } catch {
        if (!signal.aborted) setFailed(true);
      } finally {
        if (active === controller) { active = undefined; setChecking(false); }
      }
    }
    const resume = () => {
      if (document.hidden) cancel();
      else if (lastCheck.current === 0 || (verified && Date.now() - lastCheck.current >= interval)) void refresh('auto');
    };
    const reread = () => {
      cancel();
      if (document.hidden || gameModeActive()) { lastCheck.current = 0; return; }
      lastCheck.current = Date.now();
      setFailed(false);
      void refresh('local');
    };
    check.current = () => void refresh('manual');
    const timer = window.setInterval(resume,60_000);
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('sv-game-mode-start',cancel);
    window.addEventListener('sv-game-mode-end',resume);
    window.addEventListener(ownedGamesChanged,reread);
    void refresh('auto');
    return () => {
      disposed = true;
      cancel();
      clearInterval(timer);
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('sv-game-mode-start',cancel);
      window.removeEventListener('sv-game-mode-end',resume);
      window.removeEventListener(ownedGamesChanged,reread);
    };
  },[owner,repo,verified]);
  return {games,packages,pwa,online,verified,failed,checking,checkNow:()=>{setPackageCheck(n=>n+1);check.current();}};
}
