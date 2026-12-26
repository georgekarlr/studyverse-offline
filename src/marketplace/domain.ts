import type {GameTargetPlatform} from './gamePlatform';
import type { GameIntegrationType } from '../engine/gameIntegrationTypes';
import type { GameFrameworkId, StudyItemType } from '../types/study';

/** Offline domain model only. Wire formats and persistence adapters are separate. */
export interface MarketplaceIdentity {
  readonly accountId: string;
  readonly publicationId: string;
}

export type RuntimeFormat='html-v1'|'binary-v1';
export interface RuntimeFingerprint {
  /** Older local journals omit the field and represent HTML only. */
  readonly format?:RuntimeFormat;
  readonly revision: number;
  readonly sha256: string;
  readonly byteLength: number;
}

export interface PublicationMetadata {
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly youtubeVideoId: string;
  readonly visibility: 'private' | 'public';
  readonly pricing: { readonly kind: 'free' } | {
    readonly kind: 'paid';
    readonly amountMinor: number;
    readonly currency: string;
  };
  readonly versionLabel: string;
  readonly releaseNotes: string;
}

export type LibraryChange='remove'|'surrender'|'upgrade';

export interface OwnedGame extends MarketplaceIdentity {
  readonly targetPlatform?: GameTargetPlatform;
  readonly creatorAccountId: string;
  readonly category: GameIntegrationType;
  readonly framework: GameFrameworkId;
  readonly supportedTypes: readonly StudyItemType[];
  readonly metadata: PublicationMetadata;
  readonly entitlement: 'active' | 'restricted' | 'revoked';
  /** Stored acquisition rights, independent of today's listing price. */
  readonly accessKind?: 'creator'|'free'|'paid';
  readonly removed?: boolean;
  readonly upgrade?: {revision:number;byteLength:number;generation:number;label:string}|null;
  readonly availability: 'available' | 'deleted' | 'suspended';
  readonly runtime: RuntimeFingerprint | null;
}

export type LibrarySource = 'owned' | 'acquired' | 'unknown';
export type LibrarySourceFilter = 'all' | Exclude<LibrarySource, 'unknown'>;

/** Publisher identity is independent of installation and play access.
 * Missing metadata must never turn an installation into a publisher claim. */
export function librarySource(accountId: string, game?: OwnedGame): LibrarySource {
  if (!game || game.accountId !== accountId || typeof game.creatorAccountId !== 'string' || !game.creatorAccountId.trim()) return 'unknown';
  return game.creatorAccountId.toLowerCase() === accountId.toLowerCase() ? 'owned' : 'acquired';
}

export interface ManagedInstallation extends MarketplaceIdentity {
  readonly category: GameIntegrationType;
  readonly runtime: RuntimeFingerprint;
  readonly generation: string;
  readonly moduleId: string;
}

export type OwnedGameState =
  | 'not_installed'
  | 'installed'
  | 'update_available'
  | 'unavailable'
  | 'restricted'
  | 'inconsistent';

export function sameMarketplaceIdentity(a: MarketplaceIdentity, b: MarketplaceIdentity): boolean {
  return a.accountId === b.accountId && a.publicationId === b.publicationId;
}

export function isRuntimeFingerprint(value: RuntimeFingerprint): boolean {
  return Number.isSafeInteger(value.revision) && value.revision > 0
    && Number.isSafeInteger(value.byteLength) && value.byteLength > 0
    && (value.format===undefined||value.format==='html-v1'||value.format==='binary-v1')
    && /^[a-f0-9]{64}$/.test(value.sha256);
}

export function sameRuntime(a: RuntimeFingerprint, b: RuntimeFingerprint): boolean {
  return a.revision === b.revision && a.sha256 === b.sha256 && a.byteLength === b.byteLength && (a.format??'html-v1')===(b.format??'html-v1');
}

/** Metadata is not an authorization to launch or transfer. Recheck at the appropriate boundary. */
export function deriveOwnedGameState(game: OwnedGame, installation: ManagedInstallation | null): OwnedGameState {
  if (installation && (!sameMarketplaceIdentity(game, installation) || installation.category !== game.category)) {
    return 'inconsistent';
  }
  if (game.entitlement !== 'active' || game.availability === 'suspended') return 'restricted';
  if (game.availability !== 'available' || !game.runtime) return 'unavailable';
  if (!isRuntimeFingerprint(game.runtime) || (installation && !isRuntimeFingerprint(installation.runtime))) {
    return 'inconsistent';
  }
  if (!installation) return 'not_installed';
  if (sameRuntime(game.runtime, installation.runtime)) return 'installed';
  if (game.runtime.revision > installation.runtime.revision) return 'update_available';
  // A stale cache or divergent hash must not cause a downgrade or automatic replacement.
  return 'inconsistent';
}

export function listCategoryOwnedGames(
  accountId: string,
  category: GameIntegrationType,
  games: readonly OwnedGame[],
): OwnedGame[] {
  return games.filter(game => game.accountId === accountId && game.category === category);
}
