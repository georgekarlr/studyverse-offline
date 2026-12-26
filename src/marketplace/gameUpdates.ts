import { isIntegrationTypeEnabled, type GameIntegrationType } from '../engine/gameIntegrationTypes';
import { deriveOwnedGameState, librarySource, type OwnedGame, type ManagedInstallation } from './domain';
import type { DownloadIntent } from './localStore';
import { isSupportedRuntime } from './runtimeLimits';

export interface GameUpdate {
  publicationId: string;
  category: GameIntegrationType;
  title: string;
  version: string;
  kind: 'cloud' | 'device' | 'pending';
}

// One action per publication. A paid cloud switch must be confirmed separately
// before a device can install the newly selected release.
export function gameUpdates(owner: string, games: readonly OwnedGame[],
  installations: readonly ManagedInstallation[], intents: readonly DownloadIntent[]): GameUpdate[] {
  const local = new Map(installations.filter(i => i.accountId === owner).map(i => [i.publicationId, i]));
  const pending = new Map(intents.filter(i => i.accountId === owner).map(i => [i.publicationId, i]));
  const result: GameUpdate[] = [];
  for (const game of games) {
    const {publicationId, category, runtime, upgrade} = game;
    if (game.accountId !== owner || !isIntegrationTypeEnabled(category) || game.removed ||
        !runtime || !isSupportedRuntime(runtime) || game.availability !== 'available' ||
        game.entitlement !== 'active') continue;
    const installed = local.get(publicationId) ?? null;
    const state = deriveOwnedGameState(game, installed);
    const intent = pending.get(publicationId);
    const identity = {publicationId, category, title: game.metadata.title};
    if (state === 'inconsistent') continue;
    if (intent) {
      if (intent.installedRevision && installed && intent.expectedInstallGeneration === installed.generation) {
        result.push({...identity, kind:'pending', version:'Revision ' + intent.runtime.revision});
      }
    } else if (upgrade && game.accessKind === 'paid' && librarySource(owner,game) === 'acquired'
        && upgrade.revision > runtime.revision) {
      result.push({...identity, kind:'cloud', version:upgrade.label});
    } else if (state === 'update_available') {
      result.push({...identity, kind:'device', version:game.metadata.versionLabel});
    }
  }
  return result;
}
