import { StudyImageEditor, setItemImage } from './StudyImageField';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CloudUpload,
  Code2,
  Copy,
  Download,
  Eye,
  History,
  Play,
  Plus,
  Redo2,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
} from 'lucide-react';
import { createDefaultItem } from '../../data/seedStudySet';
import { CanonicalStudyItemSchema } from '../../engine/schemas';
import { validateStudyItem } from '../../engine/validator';
import {
  exportStudySetToBundle,
  triggerJsonDownload,
} from '../../services/studyService';
import {
  deleteStudySetDraftCheckpoint,
  loadStudySetDraftCheckpoint,
  saveStudySetDraftCheckpoint,
  type StudySetDraftCheckpointState,
} from '../../services/studyRecovery';
import {
  RecoveryConflictError,
  registerRecoveryFlushHandler,
} from '../../persistence/recoveryStore';
import type { StudyRepository } from '../../persistence/repository';
import type {
  AutosaveStatus,
  CanonicalStudyItem,
  ItemRevision,
  StudyItemType,
  StudySetWithItems,
} from '../../types/study';
import {
  hasEditorSnapshotChanged,
  serializeEditorSnapshot,
  type EditableStudyItem as EditableItem,
  type EditorSnapshotState as EditorSnapshot,
} from '../../engine/editorSnapshot';
import { ItemPlayer } from '../player/ItemPlayer';
import { getItemSummaryText, getItemTypeLabel, ItemTypeIcon } from '../ui/ItemTypeIcon';
import { ItemTypePickerModal } from './ItemTypePickerModal';
import { ItemVisualEditor } from './ItemVisualEditor';
import { CloudStudySetDialog } from './CloudStudySetDialog';
import { StudyWordExportDialog } from './StudyWordExportDialog';
import type { WordSource } from '../../engine/studyWordExport';

interface StudySetEditorViewProps {
  owner: string;
  studySet: StudySetWithItems;
  repo: StudyRepository;
  registerNavigationGuard?: (guard: ((onProceed: () => void) => void) | null) => void;
  onBack: () => void;
  onSaved: (updated: StudySetWithItems) => void;
  onStartPractice: (setId: string) => void;
}

function makeLocalKey(): string {
  return `k_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function StudySetEditorView({
  owner,
  studySet,
  repo,
  registerNavigationGuard,
  onBack,
  onSaved,
  onStartPractice,
}: StudySetEditorViewProps) {
  const initialSnapshot: EditorSnapshot = useMemo(
    () => ({
      title: studySet.title,
      description: studySet.description,
      subject: studySet.subject,
      tagsInput: studySet.tags.join(', '),
      items: studySet.items.map((it) => ({
        localKey: it.id,
        id: it.id,
        data: it.data,
      })),
    }),
    [studySet]
  );

  const [snapshot, setSnapshot] = useState<EditorSnapshot>(initialSnapshot);
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [editorMode, setEditorMode] = useState<'visual' | 'json'>('visual');
  const [mobileTab, setMobileTab] = useState<'items' | 'edit' | 'preview'>('edit');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cloudSource, setCloudSource] = useState<StudySetWithItems | null>(null);
  const [wordSource, setWordSource] = useState<WordSource | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<AutosaveStatus>('idle');
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [draftConflictError, setDraftConflictError] = useState<string | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState<
    | {
        kind: 'scoped';
        state: StudySetDraftCheckpointState;
        revision: number;
        baselineChanged: boolean;
      }
    | null
  >(null);
  const [revisions, setRevisions] = useState<ItemRevision[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);

  const lastSavedSignatureRef = useRef<string>(serializeEditorSnapshot(initialSnapshot));
  const baselineUpdatedAtRef = useRef<string>(studySet.updated_at);
  const hasSavedOnceRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const checkpointTimerRef = useRef<number | null>(null);
  const checkpointRevisionRef = useRef<number>(0);
  const recoveryReadFailedRef = useRef(false);
  const draftTailRef = useRef<Promise<unknown>>(Promise.resolve());
  const saveInFlightRef = useRef<Promise<boolean>|null>(null);
  const enqueueDraftOperation = <T,>(action:()=>Promise<T>):Promise<T> => {
    const next=draftTailRef.current.catch(()=>undefined).then(action);
    draftTailRef.current=next;
    return next;
  };
  const reportDraftFailure = (error:unknown) => {
    setDraftConflictError(error instanceof RecoveryConflictError
      ? 'A newer draft exists in another window. Load it or explicitly keep your edits.'
      : 'The recovery draft could not be read or saved. Keep this editor open or export your work.');
  };
  const skipNextJsonResetRef = useRef(false);
  const itemListScrollRef = useRef<HTMLDivElement | null>(null);
  const latestSnapshotRef = useRef(snapshot);
  latestSnapshotRef.current = snapshot;
  const latestSelectionRef = useRef({
    selectedIndex,
    editorMode,
    jsonText,
    jsonError,
    mobileTab,
  });
  latestSelectionRef.current = {
    selectedIndex,
    editorMode,
    jsonText,
    jsonError,
    mobileTab,
  };

  const buildDraftCheckpointState = (): StudySetDraftCheckpointState => {
    const sel = latestSelectionRef.current;
    return {
      studySetId: studySet.id,
      baselineUpdatedAt: baselineUpdatedAtRef.current,
      snapshot: latestSnapshotRef.current,
      selectedIndex: sel.selectedIndex,
      editorMode: sel.editorMode,
      jsonText: sel.jsonText,
      jsonError: sel.jsonError,
      mobileTab: sel.mobileTab,
      ...(itemListScrollRef.current ? { scrollTop: itemListScrollRef.current.scrollTop } : {}),
      savedAt: new Date().toISOString(),
    };
  };

  // Hydrate owner-scoped recovery checkpoint once on mount without deleting prior state prematurely.
  useEffect(() => {
    let active = true;
    setRecoveryReady(false);
    setPendingRecovery(null);
    checkpointRevisionRef.current = 0;
    recoveryReadFailedRef.current = false;
    void (async () => {
      try {
        const scoped = await loadStudySetDraftCheckpoint(owner, studySet.id);
        if (!active) return;
        if (scoped) {
          const snapChanged = hasEditorSnapshotChanged(
            scoped.state.snapshot,
            lastSavedSignatureRef.current
          );
          const hasUncommittedJson =
            scoped.state.jsonError !== null ||
            (scoped.state.editorMode === 'json' && scoped.state.jsonText.trim().length > 0);
          if (snapChanged || hasUncommittedJson) {
            checkpointRevisionRef.current = scoped.checkpoint.revision;
            setPendingRecovery({
              kind: 'scoped',
              state: scoped.state,
              revision: scoped.checkpoint.revision,
              baselineChanged: scoped.state.baselineUpdatedAt !== studySet.updated_at,
            });
            setRecoveryReady(true);
            return;
          }
          checkpointRevisionRef.current = scoped.checkpoint.revision;
        }
        // Unowned legacy drafts are retained, never imported automatically.
      } catch (error) {
        if(active) {
          recoveryReadFailedRef.current = true;
          reportDraftFailure(error);
        }
      } finally {
        if (active) setRecoveryReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [owner, studySet.id]);

  const commitChange = (updater: (prev: EditorSnapshot) => EditorSnapshot) => {
    setSnapshot((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-24), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, snapshot]);
    setSnapshot(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, snapshot]);
    setSnapshot(next);
  };

  const flushDraftCheckpointNow = async (strict = false) => {
    if (!recoveryReady || pendingRecovery || recoveryReadFailedRef.current) {
      if (strict) throw new Error('Resolve study draft recovery before restarting.');
      return;
    }
    const snapDirty = hasEditorSnapshotChanged(
      latestSnapshotRef.current,
      lastSavedSignatureRef.current
    );
    const hasPendingJson =
      latestSelectionRef.current.jsonError !== null ||
      (latestSelectionRef.current.editorMode === 'json' &&
        latestSelectionRef.current.jsonText.trim().length > 0);
    if (!snapDirty && !hasPendingJson) return;
    try {
      const state=structuredClone(buildDraftCheckpointState());
      await enqueueDraftOperation(async()=>{
        const saved=await saveStudySetDraftCheckpoint(owner,state,checkpointRevisionRef.current);
        checkpointRevisionRef.current=saved.revision;
        setDraftConflictError(null);
      });
    } catch (err) {
      reportDraftFailure(err);
      if (strict) throw err;
    }
  };
  const clearProtectedDraft = async () => {
    try {
      await enqueueDraftOperation(async()=>{
        if(recoveryReadFailedRef.current || checkpointRevisionRef.current===0)return;
        // Recheck at execution time: new edits may have arrived during saving.
        if(hasEditorSnapshotChanged(latestSnapshotRef.current,lastSavedSignatureRef.current) ||
           latestSelectionRef.current.jsonError ||
           (latestSelectionRef.current.editorMode==='json' && latestSelectionRef.current.jsonText.trim()))return;
        await deleteStudySetDraftCheckpoint(owner,studySet.id,checkpointRevisionRef.current);
        checkpointRevisionRef.current=0;
      });
    } catch(error) {reportDraftFailure(error);}
  };

  useEffect(() => {
    return registerRecoveryFlushHandler(
      `study_set_draft:${owner}:${studySet.id}`,
      strict => flushDraftCheckpointNow(strict)
    );
  }, [owner, studySet.id, recoveryReady, pendingRecovery]);

  const persistSnapshot = async (snap: EditorSnapshot, isManualSave = false):Promise<boolean> => {
    if (!recoveryReady || pendingRecovery || recoveryReadFailedRef.current) return false;
    const savingSignature = serializeEditorSnapshot(snap);
    const hasUnsavedItemIds = snap.items.some((it) => !it.id);
    if (savingSignature === lastSavedSignatureRef.current && !hasUnsavedItemIds) {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (!latestSelectionRef.current.jsonError) {
        await clearProtectedDraft();
      }
      if (isManualSave || hasSavedOnceRef.current) {
        setAutosaveStatus('saved');
      } else {
        setAutosaveStatus('idle');
      }
      return true;
    }

    setAutosaveStatus('saving');
    setAutosaveError(null);
    try {
      const tags = snap.tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const updated = await repo.saveStudySetAndItems({
        id: studySet.id,
        title: snap.title,
        description: snap.description,
        subject: snap.subject,
        tags,
        items: snap.items.map((it) => ({ id: it.id, data: it.data })),
        expectedUpdatedAt: baselineUpdatedAtRef.current,
      });
      lastSavedSignatureRef.current = savingSignature;
      baselineUpdatedAtRef.current = updated.updated_at;
      hasSavedOnceRef.current = true;
      // Sync generated IDs back without wiping undo stack or creating a new snapshot when IDs already match
      setSnapshot((curr) => {
        const resolved = new Map(snap.items.map((it,index)=>[it.localKey,updated.items[index]?.id]));
        const syncedItems = curr.items.map(it=>{
          const id=resolved.get(it.localKey);
          return id && it.id!==id ? {...it,id}:it;
        });
        if (syncedItems === curr.items) return curr;
        return { ...curr, items: syncedItems };
      });
      if (
        !hasEditorSnapshotChanged(latestSnapshotRef.current, savingSignature) &&
        !latestSelectionRef.current.jsonError
      ) {
        await clearProtectedDraft();
        setDraftConflictError(null);
        setAutosaveStatus('saved');
      }
      onSaved(updated);
      return true;
    } catch (err) {
      setAutosaveStatus('error');
      setAutosaveError(
        err instanceof Error
          ? `${err.message} Keep the editor open until recovery is confirmed.`
          : 'Failed to save to local SQLite. Keep the editor open.'
      );
      return false;
    }
  };
  const persistNow = async (_snap:EditorSnapshot,isManualSave=false):Promise<boolean>=>{
    if(saveInFlightRef.current) {
      if(!await saveInFlightRef.current)return false;
      return persistNow(latestSnapshotRef.current,isManualSave);
    }
    const task=persistSnapshot(structuredClone(latestSnapshotRef.current),isManualSave);
    saveInFlightRef.current=task;
    try{return await task;}finally{if(saveInFlightRef.current===task)saveInFlightRef.current=null;}
  };

  async function openCloud() {
    if (latestSelectionRef.current.jsonError || draftConflictError || recoveryReadFailedRef.current) return;
    if (!await persistNow(latestSnapshotRef.current, true)) return;
    const saved = repo.getStudySetWithItems(studySet.id);
    if (!saved || saved.updated_at !== baselineUpdatedAtRef.current ||
        latestSelectionRef.current.jsonError ||
        hasEditorSnapshotChanged(latestSnapshotRef.current, lastSavedSignatureRef.current)) {
      setAutosaveStatus('error');
      setAutosaveError('The local set changed during save. Review your edits and reopen Cloud.');
      return;
    }
    setCloudSource(saved);
  }

  // Debounced autosave + owner-scoped crash-safe recovery checkpoint
  useEffect(() => {
    if (!recoveryReady || pendingRecovery) return;
    const snapDirty = hasEditorSnapshotChanged(snapshot, lastSavedSignatureRef.current);
    const hasPendingJson =
      jsonError !== null || (editorMode === 'json' && jsonText.trim().length > 0);

    if (!snapDirty && !hasPendingJson) {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (checkpointTimerRef.current) {
        window.clearTimeout(checkpointTimerRef.current);
        checkpointTimerRef.current = null;
      }
      if(checkpointRevisionRef.current>0)void clearProtectedDraft();
      setAutosaveStatus((prev) =>
        prev === 'saving' ? (hasSavedOnceRef.current ? 'saved' : 'idle') : prev
      );
      return;
    }

    if (checkpointTimerRef.current) window.clearTimeout(checkpointTimerRef.current);
    checkpointTimerRef.current = window.setTimeout(() => {
      checkpointTimerRef.current = null;
      void flushDraftCheckpointNow();
    }, 220);

    if (snapDirty) {
      setAutosaveStatus('saving');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void persistNow(latestSnapshotRef.current);
      }, 550);
    }

    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (checkpointTimerRef.current) {
        window.clearTimeout(checkpointTimerRef.current);
        checkpointTimerRef.current = null;
      }
    };
  }, [
    snapshot,
    selectedIndex,
    editorMode,
    jsonText,
    jsonError,
    mobileTab,
    owner,
    studySet.id,
    recoveryReady,
    pendingRecovery,
  ]);

  const leaveWithProtectedWork = async (onProceed:()=>void) => {
    if(!recoveryReady || pendingRecovery || recoveryReadFailedRef.current) {
      if(!hasEditorSnapshotChanged(latestSnapshotRef.current,lastSavedSignatureRef.current) &&
         !latestSelectionRef.current.jsonError &&
         window.confirm('Leave the existing recovery draft unchanged and return later?'))onProceed();
      else if(hasEditorSnapshotChanged(latestSnapshotRef.current,lastSavedSignatureRef.current))setDraftConflictError('Resolve recovery or export your edits before leaving.');
      return;
    }
    if(saveTimerRef.current){window.clearTimeout(saveTimerRef.current);saveTimerRef.current=null;}
    if(checkpointTimerRef.current){window.clearTimeout(checkpointTimerRef.current);checkpointTimerRef.current=null;}
    if(latestSelectionRef.current.jsonError &&
        !window.confirm('Leave and retain your unapplied JSON in the recovery draft?'))return;
    try {
      await flushDraftCheckpointNow(true);
      if(hasEditorSnapshotChanged(latestSnapshotRef.current,lastSavedSignatureRef.current) || saveInFlightRef.current) {
        if(!await persistNow(latestSnapshotRef.current))return;
      }
      await flushDraftCheckpointNow(true);
      onProceed();
    }catch(error){reportDraftFailure(error);}
  };
  const guardRef=useRef(leaveWithProtectedWork);
  guardRef.current=leaveWithProtectedWork;
  useEffect(()=>{
    if(!registerNavigationGuard)return;
    registerNavigationGuard(onProceed=>{void guardRef.current(onProceed);});
    return ()=>registerNavigationGuard(null);
  },[registerNavigationGuard]);

  const currentItem = snapshot.items[selectedIndex] ?? null;

  useEffect(() => {
    if (skipNextJsonResetRef.current) {
      skipNextJsonResetRef.current = false;
      return;
    }
    if (editorMode === 'json' && currentItem) {
      setJsonText(JSON.stringify(currentItem.data, null, 2));
      setJsonError(null);
    }
  }, [editorMode, selectedIndex, currentItem?.localKey]);

  useEffect(() => {
    if (showRevisions && currentItem?.id) {
      setRevisions(repo.listItemRevisions(currentItem.id));
    }
  }, [showRevisions, currentItem?.id, repo]);

  const filteredItems = snapshot.items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => {
      if (!searchQuery.trim()) return true;
      const summary = getItemSummaryText(item.data).toLowerCase();
      const typeLabel = getItemTypeLabel(item.data.item_type).toLowerCase();
      const q = searchQuery.toLowerCase();
      return summary.includes(q) || typeLabel.includes(q);
    });

  const handleAddItem = (type: StudyItemType) => {
    const newItem: EditableItem = {
      localKey: makeLocalKey(),
      data: createDefaultItem(type),
    };
    const nextLen = snapshot.items.length;
    commitChange((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
    setSelectedIndex(nextLen);
    setPickerOpen(false);
    setMobileTab('edit');
  };

  const handleAddImportedItems = (imported: CanonicalStudyItem[]) => {
    if (imported.length === 0) return;
    const wrapped: EditableItem[] = imported.map((data) => ({
      localKey: makeLocalKey(),
      data,
    }));
    const firstNewIdx = snapshot.items.length;
    commitChange((prev) => ({
      ...prev,
      items: [...prev.items, ...wrapped],
    }));
    setSelectedIndex(firstNewIdx);
    setPickerOpen(false);
    setMobileTab('edit');
  };

  const handleDuplicateItem = (idx: number) => {
    const target = snapshot.items[idx];
    if (!target) return;
    const copy: EditableItem = {
      localKey: makeLocalKey(),
      data: JSON.parse(JSON.stringify(target.data)) as CanonicalStudyItem,
    };
    commitChange((prev) => {
      const next = [...prev.items];
      next.splice(idx + 1, 0, copy);
      return { ...prev, items: next };
    });
    setSelectedIndex(idx + 1);
  };

  const handleRemoveItem = (idx: number) => {
    commitChange((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx),
    }));
    setSelectedIndex((prevIdx) => Math.max(0, Math.min(prevIdx, snapshot.items.length - 2)));
  };

  const handleMoveItem = (from: number, to: number) => {
    if (to < 0 || to >= snapshot.items.length) return;
    commitChange((prev) => {
      const next = [...prev.items];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...prev, items: next };
    });
    setSelectedIndex(to);
  };

  const handleJsonApply = (raw: string) => {
    setJsonText(raw);
    try {
      const parsed = JSON.parse(raw);
      const checked = CanonicalStudyItemSchema.safeParse(parsed);
      if (!checked.success) {
        setJsonError(checked.error.issues[0]?.message ?? 'Invalid canonical item structure.');
        return;
      }
      setJsonError(null);
      commitChange((prev) => ({
        ...prev,
        items: prev.items.map((it, idx) =>
          idx === selectedIndex ? { ...it, data: checked.data } : it
        ),
      }));
    } catch {
      setJsonError('Invalid JSON syntax.');
    }
  };

  const itemValidationIssues = currentItem ? validateStudyItem(currentItem.data) : [];

  const handleExportSet = () => {
    let bundle;
    try {
      bundle = exportStudySetToBundle({
        ...studySet,
        title: snapshot.title,
        description: snapshot.description,
        subject: snapshot.subject,
        tags: snapshot.tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        items: snapshot.items.map((it, idx) => ({
          id: it.id ?? it.localKey,
          study_set_id: studySet.id,
          position: idx,
          item_type: it.data.item_type,
          data: it.data,
          created_at: studySet.created_at,
          updated_at: new Date().toISOString(),
        })),
      }, repo);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not export the study set.');
      return;
    }
    const safeSlug = snapshot.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'study-set';
    triggerJsonDownload(`${safeSlug}.json`, bundle);
  };

  return (
    <div className="app-mobile-page mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-5">
      {/* Draft recovery notice */}
      {pendingRecovery && (
        <div
          role="region"
          aria-label="Draft recovery"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
            <span>
              {pendingRecovery.baselineChanged
                  ? `A protected local draft (saved ${new Date(
                      pendingRecovery.state.savedAt
                    ).toLocaleString()}) was found, but the saved Study Set changed since then. Restore Draft or keep the saved Study Set?`
                  : `An unsaved local draft from ${new Date(
                      pendingRecovery.state.savedAt
                    ).toLocaleString()} was found.`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if(pendingRecovery.baselineChanged &&
                   !window.confirm('The saved study set changed. Restore this draft as your new edits and allow it to replace the saved version?'))return;
                const st=pendingRecovery.state;
                skipNextJsonResetRef.current=st.editorMode==='json';
                setSnapshot(st.snapshot);
                setSelectedIndex(st.selectedIndex);
                setEditorMode(st.editorMode);
                setJsonText(st.jsonText);
                setJsonError(st.jsonError);
                setMobileTab(st.mobileTab);
                if(typeof st.scrollTop==='number')window.requestAnimationFrame(()=>{
                  if(itemListScrollRef.current)itemListScrollRef.current.scrollTop=st.scrollTop??0;
                });
                setPendingRecovery(null);
              }}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
            >
              Restore Draft
            </button>
            <button
              type="button"
              onClick={() => {
                const expected=pendingRecovery.revision;
                void enqueueDraftOperation(async()=>{
                  await deleteStudySetDraftCheckpoint(owner,studySet.id,expected);
                  checkpointRevisionRef.current=0;
                  setPendingRecovery(null);
                  setDraftConflictError(null);
                }).catch(reportDraftFailure);
              }}
              className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-xs font-medium"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {draftConflictError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
        >
          <span>{draftConflictError}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const latest = await loadStudySetDraftCheckpoint(owner, studySet.id);
                  if (latest) {
                    skipNextJsonResetRef.current = latest.state.editorMode === 'json';
                    setSnapshot(latest.state.snapshot);
                    setSelectedIndex(latest.state.selectedIndex);
                    setEditorMode(latest.state.editorMode);
                    setJsonText(latest.state.jsonText);
                    setJsonError(latest.state.jsonError);
                    setMobileTab(latest.state.mobileTab);
                    checkpointRevisionRef.current = latest.checkpoint.revision;
                  }else checkpointRevisionRef.current=0;
                  recoveryReadFailedRef.current=false;
                  setDraftConflictError(null);
                })().catch(reportDraftFailure);
              }}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
            >
              Load Newer Draft
            </button>
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  const latest = await loadStudySetDraftCheckpoint(owner, studySet.id);
                  if(!window.confirm('Replace the current recovery draft with your edits?'))return;
                  const state=structuredClone(buildDraftCheckpointState());
                  await enqueueDraftOperation(async()=>{
                    const saved=await saveStudySetDraftCheckpoint(owner,state,latest?.checkpoint.revision??0);
                    checkpointRevisionRef.current=saved.revision;
                    recoveryReadFailedRef.current=false;
                    setDraftConflictError(null);
                  });
                })().catch(reportDraftFailure);
              }}
              className="rounded-lg border border-amber-400/50 px-3 py-1.5 text-xs font-medium"
            >
              Keep My Edits
            </button>
          </div>
        </div>
      )}

      {/* Top editor action bar */}
      <div className="editor-actions holo-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-3 sm:p-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={()=>void leaveWithProtectedWork(onBack)}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-normal max-w-full"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Library</span>
          </button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 line-clamp-2">
              {snapshot.title || 'Untitled Study Set'}
            </h1>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="tabular-nums">
                {snapshot.items.length} {snapshot.items.length === 1 ? 'item' : 'items'}
              </span>
              <span aria-hidden="true">·</span>
              <span
                role="status"
                aria-live="polite"
                className={
                  autosaveStatus === 'error'
                    ? 'text-rose-500 font-semibold'
                    : autosaveStatus === 'saving'
                    ? 'text-amber-500 font-medium'
                    : 'text-emerald-600 dark:text-emerald-400 font-medium'
                }
              >
                {autosaveStatus === 'saving'
                  ? 'Saving…'
                  : autosaveStatus === 'saved'
                  ? 'Saved offline'
                  : autosaveStatus === 'error'
                  ? 'Save error'
                  : 'Ready'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            aria-label="Undo edit" title="Undo edit"
            className="holo-btn-secondary rounded-xl p-2 text-slate-700 dark:text-slate-200 disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            aria-label="Redo edit" title="Redo edit"
            className="holo-btn-secondary rounded-xl p-2 text-slate-700 dark:text-slate-200 disabled:opacity-40"
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleExportSet}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-normal max-w-full"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button type="button" disabled={!snapshot.items.length} onClick={()=>setWordSource({id:studySet.id,title:snapshot.title,items:snapshot.items.map(it=>({id:it.id??it.localKey,data:it.data}))})} className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-normal max-w-full disabled:opacity-40"><Download className="h-4 w-4" aria-hidden="true"/> Export to Word</button>
          <button
            type="button"
            onClick={() => void persistNow(snapshot, true)}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-normal max-w-full"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            <span>Save Locally</span>
          </button>
          <button type="button" disabled={!snapshot.items.length || !recoveryReady || !!pendingRecovery || !!jsonError || !!draftConflictError || recoveryReadFailedRef.current}
            onClick={() => void openCloud()}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium disabled:opacity-40">
            <CloudUpload className="h-4 w-4" aria-hidden="true" />
            <span>Save to Cloud</span>
          </button>
          <button
            type="button"
            disabled={snapshot.items.length === 0}
            onClick={()=>void leaveWithProtectedWork(()=>onStartPractice(studySet.id))}
            className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40 whitespace-normal max-w-full"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>Start practice</span>
          </button>
        </div>
      </div>

      {autosaveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-900 dark:text-rose-100"
        >
          <span>{autosaveError}</span>
          <button
            type="button"
            onClick={() => void persistNow(snapshot, true)}
            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Retry Save
          </button>
        </div>
      )}

      {/* Study Set Metadata */}
      <section
        aria-label="Study Set details"
        className="holo-card rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-4"
      >
        <div className="md:col-span-2">
          <label htmlFor="set-title" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Study Set Title
          </label>
          <input
            id="set-title"
            type="text"
            value={snapshot.title}
            onChange={(e) => commitChange((p) => ({ ...p, title: e.target.value }))}
            className="holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label htmlFor="set-subject" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Subject
          </label>
          <input
            id="set-subject"
            type="text"
            value={snapshot.subject}
            onChange={(e) => commitChange((p) => ({ ...p, subject: e.target.value }))}
            className="holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <div>
          <label htmlFor="set-tags" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Tags (comma-separated)
          </label>
          <input
            id="set-tags"
            type="text"
            value={snapshot.tagsInput}
            onChange={(e) => commitChange((p) => ({ ...p, tagsInput: e.target.value }))}
            placeholder="biology, exam 1"
            className="holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="md:col-span-4">
          <label htmlFor="set-desc" className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Description
          </label>
          <input
            id="set-desc"
            type="text"
            value={snapshot.description}
            onChange={(e) => commitChange((p) => ({ ...p, description: e.target.value }))}
            placeholder="What does this Study Set cover?"
            className="holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
      </section>

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-900/60 p-1">
        {(
          [
            ['items', `Items (${snapshot.items.length})`],
            ['edit', 'Editor'],
            ['preview', 'Live Preview'],
          ] as const
        ).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`flex-1 rounded-lg py-2 text-xs font-semibold transition-colors ${
              mobileTab === tab
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 3-Pane Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-start min-w-0">
        {/* Left Pane: Searchable Item List */}
        <aside
          className={`holo-card lg:col-span-3 rounded-2xl overflow-hidden ${
            mobileTab === 'items' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="p-3 border-b border-slate-200/70 dark:border-slate-700/50 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Study Items
              </h2>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="holo-btn-primary inline-flex min-h-11 items-center gap-1 rounded-xl px-3 py-2 text-sm font-semibold whitespace-normal max-w-full"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Item</span>
              </button>
            </div>
            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter items…"
                aria-label="Filter study items"
                className="holo-input min-h-11 w-full rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div
            ref={itemListScrollRef}
            className="max-h-[540px] overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-700/50"
          >
            {filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {snapshot.items.length === 0
                  ? 'Choose Add Item to create your first question or flashcard.'
                  : 'No items match your filter.'}
                {searchQuery && <button type="button" className="mx-auto mt-2 block min-h-10 font-semibold text-indigo-700 dark:text-sky-300"
                  onClick={() => setSearchQuery('')}>Clear filter</button>}
              </div>
            ) : (
              filteredItems.map(({ item, idx }) => {
                const active = idx === selectedIndex;
                const hasErr =
                  validateStudyItem(item.data).filter((i) => i.severity === 'error').length > 0;
                return (
                  <div
                    key={item.localKey}
                    className={`p-3 transition-colors ${
                      active
                        ? 'bg-indigo-500/12 dark:bg-sky-500/12'
                        : 'hover:bg-slate-200/30 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIndex(idx);
                        setMobileTab('edit');
                      }}
                      className="w-full text-left flex items-start gap-2.5"
                    >
                      <span className="mt-0.5 text-indigo-600 dark:text-sky-400 shrink-0">
                        <ItemTypeIcon type={item.data.item_type} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                          <span className="truncate">
                            {idx + 1}. {getItemTypeLabel(item.data.item_type)}
                          </span>
                          {hasErr && (
                            <span
                              className="text-amber-500 shrink-0"
                              title="Item needs attention"
                            >
                              !
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                          {getItemSummaryText(item.data)}
                        </p>
                      </div>
                    </button>

                    {active && (
                      <div className="mt-2 flex items-center justify-end gap-1 pt-2 border-t border-slate-200/70 dark:border-slate-700/50">
                        <button
                          type="button"
                          aria-label={`Move item ${idx + 1} up`}
                          disabled={idx === 0}
                          onClick={() => handleMoveItem(idx, idx - 1)}
                          className="p-1 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move item ${idx + 1} down`}
                          disabled={idx === snapshot.items.length - 1}
                          onClick={() => handleMoveItem(idx, idx + 1)}
                          className="p-1 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Duplicate item ${idx + 1}`}
                          onClick={() => handleDuplicateItem(idx)}
                          className="p-1 rounded text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove item ${idx + 1}`}
                          onClick={() => handleRemoveItem(idx)}
                          className="p-1 rounded text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Pane: Visual or JSON Editor */}
        <section
          className={`holo-card lg:col-span-5 rounded-2xl p-5 space-y-4 ${
            mobileTab === 'edit' ? 'block' : 'hidden lg:block'
          }`}
        >
          {currentItem ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 pb-3">
                <div className="flex items-center gap-2">
                  <ItemTypeIcon
                    type={currentItem.data.item_type}
                    className="h-4 w-4 text-indigo-500 dark:text-sky-400"
                  />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Edit {getItemTypeLabel(currentItem.data.item_type)}
                  </h2>
                </div>

                <div className="flex items-center gap-1.5">
                  {currentItem.id && (
                    <button
                      type="button"
                      onClick={() => setShowRevisions((v) => !v)}
                      className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>History</span>
                    </button>
                  )}

                  <div className="flex items-center rounded-xl bg-slate-200/70 dark:bg-slate-900/70 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setEditorMode('visual')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                        editorMode === 'visual'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                      <span>Visual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorMode('json')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                        editorMode === 'json'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500'
                      }`}
                    >
                      <Code2 className="h-3 w-3" aria-hidden="true" />
                      <span>JSON</span>
                    </button>
                  </div>
                </div>
              </div>

              {showRevisions && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span>Item Revision History</span>
                    <button
                      type="button"
                      onClick={() => setShowRevisions(false)}
                      className="text-slate-400 hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                  {revisions.length === 0 ? (
                    <p className="text-xs text-slate-500">No prior revisions saved for this item yet.</p>
                  ) : (
                    <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                      {revisions.map((rev) => (
                        <li
                          key={rev.id}
                          className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
                        >
                          <span className="font-mono">{new Date(rev.created_at).toLocaleString()}</span>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                const checked = CanonicalStudyItemSchema.safeParse(JSON.parse(rev.snapshot_json));
                                if (!checked.success) { setJsonError('This historical revision uses an unavailable study item format.'); return; }
                                const parsed = checked.data;
                                commitChange((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it, idx) =>
                                    idx === selectedIndex ? { ...it, data: parsed } : it
                                  ),
                                }));
                                setShowRevisions(false);
                              } catch {
                                // Ignore corrupt revision
                              }
                            }}
                            className="text-indigo-500 hover:underline font-medium"
                          >
                            Restore
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {editorMode === 'visual' ? (
                <StudyImageEditor.Provider key={currentItem.localKey} value={{
                  repo, setId: studySet.id,
                  update: (target, value) => commitChange(prev => ({
                    ...prev,
                    items: prev.items.map(it => it.localKey === currentItem.localKey
                      ? { ...it, data: setItemImage(it.data, target, value) } : it),
                  })),
                }}>
                  {currentItem.data.item_type !== 'fill_blank' && currentItem.data.item_type !== 'short_answer' &&
                    <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">
                      Use text, an image, or both. Added images stay on this device and can be exported with the set.
                    </p>}
                  <ItemVisualEditor
                    item={currentItem.data}
                    onChange={(updatedData) =>
                      commitChange((prev) => ({
                        ...prev,
                        items: prev.items.map((it, idx) =>
                          idx === selectedIndex ? { ...it, data: updatedData } : it
                        ),
                      }))
                    }
                  />
                </StudyImageEditor.Provider>
              ) : (
                <div className="space-y-2">
                  <label htmlFor="raw-json-editor" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Canonical StudyVerse Item JSON
                  </label>
                  <textarea
                    id="raw-json-editor"
                    rows={16}
                    value={jsonText}
                    onChange={(e) => handleJsonApply(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                  {jsonError && (
                    <p role="alert" className="text-xs text-rose-500 font-medium">
                      {jsonError}
                    </p>
                  )}
                </div>
              )}

              {itemValidationIssues.length > 0 && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-1"
                >
                  <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Validation Issues
                  </div>
                  <ul className="list-disc pl-4 text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
                    {itemValidationIssues.map((iss, i) => (
                      <li key={i}>{iss.message}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                This Study Set does not have any items yet.
              </p>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Your First Item</span>
              </button>
            </div>
          )}
        </section>

        {/* Right Pane: Live Interactive Learner Preview */}
        <aside
          className={`holo-card lg:col-span-4 rounded-2xl p-5 space-y-4 ${
            mobileTab === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center gap-2 border-b border-slate-200/70 dark:border-slate-700/50 pb-3">
            <Eye className="h-4 w-4 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live Learner Preview
            </h2>
          </div>

          {currentItem ? (
            <>
            <ItemPlayer imageSource={{ repo, setId: studySet.id }}
              item={currentItem.data}
              itemKey={`${currentItem.localKey}_${JSON.stringify(currentItem.data).length}`}
              mode="preview"
            />
            </>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              Select or add an item to preview how learners interact with it.
            </p>
          )}
        </aside>
      </div>

      {cloudSource && <CloudStudySetDialog owner={owner} source={cloudSource} onClose={() => setCloudSource(null)} />}
      {wordSource&&<StudyWordExportDialog repo={repo} editor sources={[wordSource]} initialSetIds={[wordSource.id]} onClose={()=>setWordSource(null)}/>}
      <ItemTypePickerModal
        open={pickerOpen}
        onSelect={handleAddItem}
        onImportItems={handleAddImportedItems}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
}
