import type {
  GameModuleId,
  GameModuleRecord,
  StudyItemType,
  StudyQueueItem,
  StudySetWithItems,
} from '../types/study';
import { generateModuleStarterCode } from './frameworkCompiler';
import { isIntegrationTypeEnabled } from './gameIntegrationTypes';
import { generateModuleStarterFiles } from './multiFileBundler';
import { isItemValid } from './validator';
import { ACTIVE_STUDY_ITEM_TYPES, isActiveStudyItemType } from '../types/study';

export const ALL_ITEM_TYPES: StudyItemType[] = [...ACTIVE_STUDY_ITEM_TYPES];

export const DEFAULT_IDE_MODULE_TEMPLATE = generateModuleStarterCode('vanilla', [
  'multiple_choice',
]);

export const DEFAULT_IDE_MODULE_FILES = generateModuleStarterFiles('vanilla', [
  'multiple_choice',
]);

export const BUILTIN_GAME_MODULES: Array<
  Omit<GameModuleRecord, 'created_at' | 'updated_at'>
> = [
  {
    id: 'standard',
    name: 'Study Standard',
    bundle_name: null,
    description:
      'Default StudyVerse interactive module supporting all seven Study Item formats.',
    game_type: 'standard_study',
    framework: 'vanilla',
    supported_types: ALL_ITEM_TYPES,
    installed: true,
    is_builtin: true,
    source_code: '',
  },
];

export function isModuleCompatibleWithItem(
  mod: GameModuleRecord,
  itemType: StudyItemType
): boolean {
  return (
    mod.installed &&
    isIntegrationTypeEnabled(mod.game_type) &&
    mod.game_type === 'standard_study' &&
    isActiveStudyItemType(itemType) &&
    (mod.id === 'standard' || mod.supported_types.includes(itemType))
  );
}

export function buildStudyQueue(
  sets: StudySetWithItems[],
  options?: { defaultModuleId?: GameModuleId }
): StudyQueueItem[] {
  const defaultMod = options?.defaultModuleId ?? 'standard';
  const queue: StudyQueueItem[] = [];
  for (const set of sets) {
    for (const item of set.items) {
      if (!isItemValid(item.data)) continue;
      queue.push({
        queueKey: `${set.id}::${item.id}`,
        studySetId: set.id,
        studySetTitle: set.title,
        item,
        included: true,
        moduleId: defaultMod,
      });
    }
  }
  return queue;
}

export function bulkAssignModuleToQueue(
  queue: StudyQueueItem[],
  mod: GameModuleRecord,
  filterType?: StudyItemType
): StudyQueueItem[] {
  if (
    !mod.installed ||
    !isIntegrationTypeEnabled(mod.game_type) ||
    mod.game_type !== 'standard_study'
  ) {
    return queue;
  }
  return queue.map((entry) => {
    if (!entry.included) return entry;
    if (filterType && entry.item.item_type !== filterType) return entry;
    if (!isModuleCompatibleWithItem(mod, entry.item.item_type)) return entry;
    return { ...entry, moduleId: mod.id };
  });
}

export function assignModuleToQueueItem(
  queue: StudyQueueItem[],
  queueKey: string,
  mod: GameModuleRecord
): StudyQueueItem[] {
  return queue.map((entry) => {
    if (entry.queueKey !== queueKey) return entry;
    if (!isModuleCompatibleWithItem(mod, entry.item.item_type)) return entry;
    return { ...entry, moduleId: mod.id };
  });
}

export function reorderQueueItem(
  queue: StudyQueueItem[],
  fromIndex: number,
  toIndex: number
): StudyQueueItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex >= queue.length ||
    fromIndex === toIndex
  ) {
    return queue;
  }
  const next = [...queue];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function toggleQueueItemIncluded(
  queue: StudyQueueItem[],
  queueKey: string,
  included: boolean
): StudyQueueItem[] {
  return queue.map((entry) =>
    entry.queueKey === queueKey ? { ...entry, included } : entry
  );
}

export function deterministicShuffle<T>(arr: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
