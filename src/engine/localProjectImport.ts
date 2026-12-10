import type { DroppedFolderEntryInput } from './ideHelpers';

/** Keep source and resource paths relative to a selected, manifest-bearing game root. */
export function splitLocalProjectEntries(entries: readonly DroppedFolderEntryInput[]) {
  const manifests = entries.filter(e => !e.isDir && !e.file && /(^|\/)studyverse\.game\.json$/.test(e.path));
  const manifest = manifests.length === 1 ? manifests[0] : undefined;
  const prefix = manifest?.path.slice(0, -'studyverse.game.json'.length) ?? '';
  const stripRoot = Boolean(prefix && entries.every(e => e.path === prefix.slice(0, -1) || e.path.startsWith(prefix)));
  let declaredEntry: string | undefined;
  if (manifest && (!prefix || stripRoot)) {
    const metadata = JSON.parse(manifest.content);
    if (typeof metadata?.entry_file === 'string') declaredEntry = metadata.entry_file;
  }
  const textEntries: DroppedFolderEntryInput[] = [];
  const resourceItems: Array<{ path: string; file: File }> = [];
  for (const entry of entries) {
    const path = stripRoot ? entry.path.slice(prefix.length) : entry.path;
    if (!path) continue;
    if (!entry.isDir && entry.file) resourceItems.push({ path, file: entry.file });
    else textEntries.push({ ...entry, path });
  }
  return { textEntries, resourceItems, declaredEntry };
}
