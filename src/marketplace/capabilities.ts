/** Use persisted, trusted origin; never derive this from display metadata or an imported file. */
export type GameOrigin = 'local_project' | 'manual_import' | 'built_in' | 'marketplace_managed';
export type ProjectAction = 'edit_source' | 'export_app' | 'export_package' | 'backup_runtime' | 'submit_project';

export interface ManagedCapabilities {
  readonly editSource: false;
  readonly exportApp: false;
  readonly exportPackage: false;
  readonly backupRuntime: false;
  readonly submitProject: false;
}

export const MANAGED_CAPABILITIES: ManagedCapabilities = Object.freeze({
  editSource: false,
  exportApp: false,
  exportPackage: false,
  backupRuntime: false,
  submitProject: false,
});

const actionKeys: Record<ProjectAction, keyof ManagedCapabilities> = {
  edit_source: 'editSource',
  export_app: 'exportApp',
  export_package: 'exportPackage',
  backup_runtime: 'backupRuntime',
  submit_project: 'submitProject',
};

/**
 * Marketplace-specific denial policy, composed with existing local project policies.
 * A recognized non-marketplace origin does not override any existing restrictions.
 * Missing/invalid origin fails closed for callers using this policy.
 */
export function allowsProjectActionByOrigin(origin: unknown, action: ProjectAction): boolean {
  if (origin === 'marketplace_managed') return MANAGED_CAPABILITIES[actionKeys[action]];
  return origin === 'local_project' || origin === 'manual_import' || origin === 'built_in';
}

export function assertProjectActionByOrigin(origin: unknown, action: ProjectAction): void {
  if (!allowsProjectActionByOrigin(origin, action)) {
    throw new Error('This game is managed by StudyVerse and is not available for that operation.');
  }
}
