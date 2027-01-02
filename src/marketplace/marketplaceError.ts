const REASONS = ['upload', 'paused', 'finishing', 'provider', 'storage'] as const;
export interface PublicationBlocker {
  readonly reason: typeof REASONS[number];
  readonly title: string | null;
}

export function readPublicationBlocker(value: unknown): PublicationBlocker | null {
  if (!value || typeof value !== 'object') return null;
  const {reason, title} = value as Partial<PublicationBlocker>;
  if (!reason || !REASONS.includes(reason)) return null;
  if (title !== null && (typeof title !== 'string' || !title.trim() || title.length > 120 || /[\r\n\t]/.test(title))) return null;
  return {reason, title};
}

export class MarketplaceApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string,
    readonly blocker: PublicationBlocker | null = null) {
    super(message);
    this.name = 'MarketplaceApiError';
  }
}
