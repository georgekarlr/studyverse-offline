import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  CopyPlus,
  Edit3,
  FileCode2,
  FileJson,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getFrameworkInfo } from '../../engine/frameworkCompiler';
import {
  buildFileTree,
  collectAllFolderPaths,
  getAncestorFolderPaths,
  normalizeFolderPath,
  searchProjectFiles,
  type DroppedFolderEntryInput,
  type IdeTreeNode,
} from '../../engine/ideHelpers';
import {
  getFileLanguage,
  isEntryFile,
  normalizeFilePath,
  type ProjectDiagnostic,
} from '../../engine/multiFileBundler';
import type { GameModuleFile, GameModuleRecord } from '../../types/study';
import type { UniversalDraftAsset } from '../../engine/runtime/assets/universalSessionDraft';
import { formatBytesCompact } from '../../persistence/projectContent/quotaManager';
import { readDroppedDataTransfer, readInputFileList } from './folderDropReader';

interface FileExplorerProps {
  projectName: string;
  assetPanel?: React.ReactNode;
  resourceAssets?: readonly UniversalDraftAsset[];
  selectedAssetPath?: string | null;
  onSelectAsset?: (path: string) => void;
  onRemoveAsset?: (path: string) => void;
  onImportResourceEntries?: (items: Array<{ path: string; file: File }>) => void;
  files: GameModuleFile[];
  explicitFolders: string[];
  activeFilePath: string;
  entryFilePath: string;
  dirtyPaths: Set<string>;
  diagnostics: ProjectDiagnostic[];
  customModules: GameModuleRecord[];
  editingModuleId?: string;
  sidebarTab: 'explorer' | 'search';
  searchFocusTick?: number;
  onChangeSidebarTab: (tab: 'explorer' | 'search') => void;
  onSelectFile: (path: string, line?: number) => void;
  onCreateFile: (path: string) => { ok: boolean; error?: string };
  onDuplicateFile: (path: string) => { ok: boolean; error?: string };
  onRenameFile: (oldPath: string, newPath: string) => { ok: boolean; error?: string };
  onDeleteFile: (path: string) => void;
  onCreateFolder: (folderPath: string) => { ok: boolean; error?: string };
  onRenameFolder: (oldFolderPath: string, newFolderPath: string) => { ok: boolean; error?: string };
  onDeleteFolder: (folderPath: string) => { ok: boolean; error?: string };
  onImportDroppedEntries: (entries: DroppedFolderEntryInput[]) => void;
  onSetEntryFile: (path: string) => void;
  onLoadModule: (mod: GameModuleRecord) => void;
  onStartNewModule: () => void;
  onImportModuleJson?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  acceptsEntry?: (path:string)=>boolean;
  fileExtensionsLabel?:string;
  beginFileImport?:()=>((entries:DroppedFolderEntryInput[])=>void);
  beginProjectImport?: () => (entries: DroppedFolderEntryInput[]) => Promise<string>;
  projectImportBusy?: boolean;
  projectImportEpoch?: number;
  strictTextImport?:boolean;
}

function renderFileIcon(path: string) {
  const lang = getFileLanguage(path);
  if (lang === 'json') {
    return <FileJson className="h-3.5 w-3.5 text-amber-500 shrink-0" aria-hidden="true" />;
  }
  if (lang === 'css') {
    return <FileText className="h-3.5 w-3.5 text-sky-500 shrink-0" aria-hidden="true" />;
  }
  if (lang === 'html') {
    return <FileCode2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />;
  }
  return <FileCode2 className="h-3.5 w-3.5 text-indigo-500 shrink-0" aria-hidden="true" />;
}

export function FileExplorer({
  projectName,
  assetPanel,
  resourceAssets,
  selectedAssetPath,
  onSelectAsset,
  onRemoveAsset,
  onImportResourceEntries,
  files,
  explicitFolders,
  activeFilePath,
  entryFilePath,
  dirtyPaths,
  diagnostics,
  customModules,
  editingModuleId,
  sidebarTab,
  searchFocusTick,
  onChangeSidebarTab,
  onSelectFile,
  onCreateFile,
  onDuplicateFile,
  onRenameFile,
  onDeleteFile,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onImportDroppedEntries,
  onSetEntryFile,
  onLoadModule,
  onStartNewModule,
  onImportModuleJson,
  acceptsEntry=isEntryFile,
  fileExtensionsLabel='.js, .css, .json, .html',
  beginFileImport,
  beginProjectImport,
  projectImportBusy = false,
  projectImportEpoch,
  strictTextImport=false,
}: FileExplorerProps) {
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(() => new Set());
  const [createMode, setCreateMode] = useState<'file' | 'folder' | null>(null);
  const [newPathInput, setNewPathInput] = useState('src/');
  const [formError, setFormError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepthRef = React.useRef(0);
  const importingRef = React.useRef(false);
  const importViewEpoch = React.useRef(0);
  const [importStatus, setImportStatus] = useState<{ phase: 'reading' | 'validating' | 'done' | 'error'; message: string } | null>(null);
  useEffect(() => {
    importViewEpoch.current += 1;
    setImportStatus(null);
  }, [projectImportEpoch]);

  const [renamingNode, setRenamingNode] = useState<{ path: string; isDir: boolean } | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [modulesExpanded, setModulesExpanded] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);

  const tree = useMemo(() => buildFileTree(files, explicitFolders), [files, explicitFolders]);
  const allFolderPaths = useMemo(
    () => collectAllFolderPaths(files, explicitFolders),
    [files, explicitFolders]
  );

  // Auto-expand ancestor folders when active file changes
  useEffect(() => {
    const ancestors = getAncestorFolderPaths(activeFilePath);
    if (ancestors.length === 0) return;
    setCollapsedDirs((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const dir of ancestors) {
        if (next.has(dir)) {
          next.delete(dir);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [activeFilePath]);

  useEffect(() => {
    if (sidebarTab === 'search' && searchFocusTick) {
      const el = document.getElementById('ide-project-search-input');
      el?.focus();
    }
  }, [sidebarTab, searchFocusTick]);

  const errorCountByFile = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of diagnostics) {
      map.set(d.filePath, (map.get(d.filePath) ?? 0) + 1);
    }
    return map;
  }, [diagnostics]);

  const searchGroups = useMemo(
    () => searchProjectFiles(files, searchQuery, { caseSensitive, wholeWord }),
    [files, searchQuery, caseSensitive, wholeWord]
  );

  const totalSearchMatches = useMemo(
    () => searchGroups.reduce((acc, g) => acc + g.matches.length, 0),
    [searchGroups]
  );

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const expandAncestorsOf = (path: string) => {
    const parts = path.split('/').filter(Boolean);
    if (parts.length <= 1) return;
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      let acc = '';
      for (let i = 0; i < parts.length; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        next.delete(acc);
      }
      return next;
    });
  };

  const openCreator = (mode: 'file' | 'folder', baseFolder?: string) => {
    const prefix = baseFolder ? `${normalizeFolderPath(baseFolder)}/` : 'src/';
    if (baseFolder) {
      expandAncestorsOf(baseFolder);
    }
    onChangeSidebarTab('explorer');
    setCreateMode(mode);
    setNewPathInput(prefix);
    setFormError(null);
  };

  const handleConfirmCreate = () => {
    if (createMode === 'folder') {
      const norm = normalizeFolderPath(newPathInput);
      if (!norm) {
        setFormError('Enter a folder path such as src/game/entities');
        return;
      }
      const res = onCreateFolder(norm);
      if (!res.ok) {
        setFormError(res.error ?? 'Could not create folder.');
        return;
      }
      expandAncestorsOf(norm);
      setCreateMode(null);
      setNewPathInput('src/');
      setFormError(null);
      return;
    }

    const norm = normalizeFilePath(newPathInput);
    if (!norm) {
      setFormError('Enter a filename such as src/game/physics.js');
      return;
    }
    const res = onCreateFile(norm);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not create file.');
      return;
    }
    expandAncestorsOf(norm);
    setCreateMode(null);
    setNewPathInput('src/');
    setFormError(null);
  };

  const handleConfirmRename = (oldPath: string, isDir: boolean) => {
    if (isDir) {
      const norm = normalizeFolderPath(renameValue);
      if (!norm) {
        setFormError('Folder path cannot be empty.');
        return;
      }
      const res = onRenameFolder(oldPath, norm);
      if (!res.ok) {
        setFormError(res.error ?? 'Could not rename folder.');
        return;
      }
      expandAncestorsOf(norm);
      setRenamingNode(null);
      setRenameValue('');
      setFormError(null);
      return;
    }

    const norm = normalizeFilePath(renameValue);
    if (!norm) {
      setFormError('File path cannot be empty.');
      return;
    }
    const res = onRenameFile(oldPath, norm);
    if (!res.ok) {
      setFormError(res.error ?? 'Could not rename file.');
      return;
    }
    expandAncestorsOf(norm);
    setRenamingNode(null);
    setRenameValue('');
    setFormError(null);
  };

  const handleDeleteFolderClick = (folderPath: string) => {
    const res = onDeleteFolder(folderPath);
    if (!res.ok && res.error) {
      setFormError(res.error);
    } else {
      setFormError(null);
    }
  };

  const handleExplorerDragEnter = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDraggingOver(true);
  };

  const handleExplorerDragOver = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDraggingOver) setIsDraggingOver(true);
  };

  const handleExplorerDragLeave = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const dispatchDroppedEntries = (
    entries: DroppedFolderEntryInput[],
    acceptText: (items: DroppedFolderEntryInput[]) => void
  ) => {
    const resourceItems = entries
      .filter((entry): entry is DroppedFolderEntryInput & { file: File } => Boolean(!entry.isDir && entry.file))
      .map((entry) => ({ path: entry.path, file: entry.file }));
    const textEntries = entries.filter((entry) => entry.isDir || !entry.file);

    if (resourceItems.length > 0 && onImportResourceEntries) {
      onImportResourceEntries(resourceItems);
    }
    if (resourceItems.length === 0 || textEntries.some((entry) => !entry.isDir)) {
      acceptText(textEntries);
    }
  };

  const importSelection = async (read: () => Promise<DroppedFolderEntryInput[]>) => {
    if (importingRef.current || projectImportBusy) return;
    importingRef.current = true;
    const epoch = importViewEpoch.current;
    const update = (status: typeof importStatus) => {
      if (importViewEpoch.current === epoch) setImportStatus(status);
    };
    setFormError(null);
    update({ phase: 'reading', message: 'Reading selected files…' });
    try {
      const acceptProject = beginProjectImport?.();
      const acceptText = acceptProject ? undefined : beginFileImport?.() ?? onImportDroppedEntries;
      const entries = await read();
      if (importViewEpoch.current !== epoch) return;
      if (acceptProject) {
        update({ phase: 'validating', message: 'Validating source files and assets…' });
        const message = await acceptProject(entries);
        update({ phase: 'done', message });
      } else if (acceptText) {
        dispatchDroppedEntries(entries, acceptText);
        update(null);
      }
    } catch (error) {
      update({ phase: 'error', message: error instanceof Error ? error.message : 'Could not import selected files.' });
    } finally {
      importingRef.current = false;
    }
  };

  const handleExplorerDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    const transfer = e.dataTransfer;
    if (!transfer) return;
    await importSelection(() => readDroppedDataTransfer(transfer, strictTextImport));
  };

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (files.length) await importSelection(() => readInputFileList(files, strictTextImport));
  };

  const renderNode = (node: IdeTreeNode, depth: number): React.ReactNode => {
    const indentPx = 8 + Math.min(depth, 7) * 12;

    if (renamingNode && renamingNode.path === node.path && renamingNode.isDir === node.isDir) {
      return (
        <div
          key={`rename:${node.isDir ? 'dir' : 'file'}:${node.path}`}
          style={{ paddingLeft: `${indentPx}px` }}
          className="pr-2 py-1 flex items-center gap-1"
        >
          <input
            type="text"
            aria-label={`Rename ${node.path}`}
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirmRename(node.path, node.isDir);
              if (e.key === 'Escape') {
                setRenamingNode(null);
                setFormError(null);
              }
            }}
            autoFocus
            className="min-w-0 flex-1 rounded border border-indigo-500 bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Confirm rename"
            onClick={() => handleConfirmRename(node.path, node.isDir)}
            className="p-0.5 text-emerald-500 hover:text-emerald-400 shrink-0"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Cancel rename"
            onClick={() => {
              setRenamingNode(null);
              setFormError(null);
            }}
            className="p-0.5 text-slate-400 hover:text-slate-200 shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      );
    }

    if (node.isDir) {
      const isCollapsed = collapsedDirs.has(node.path);
      return (
        <div key={`dir:${node.path}`} className="relative">
          <div className="group flex items-center justify-between gap-1 pr-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors">
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              aria-expanded={!isCollapsed}
              style={{ paddingLeft: `${indentPx}px` }}
              className="flex-1 min-w-0 flex items-center gap-1.5 py-1 text-left text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {isCollapsed ? (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              )}
              {isCollapsed ? (
                <Folder className="h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden="true" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" aria-hidden="true" />
              )}
              <span className="truncate font-mono text-[11px]">{node.name}</span>
            </button>

            <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 focus-within:opacity-100 shrink-0">
              <button
                type="button"
                title={`New file in ${node.path}`}
                aria-label={`New file in ${node.path}`}
                onClick={() => openCreator('file', node.path)}
                className="p-1 text-slate-400 hover:text-indigo-500 rounded"
              >
                <FilePlus className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                title={`New subfolder in ${node.path}`}
                aria-label={`New subfolder in ${node.path}`}
                onClick={() => openCreator('folder', node.path)}
                className="p-1 text-slate-400 hover:text-indigo-500 rounded"
              >
                <FolderPlus className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                title={`Rename folder ${node.path}`}
                aria-label={`Rename folder ${node.path}`}
                onClick={() => {
                  setRenamingNode({ path: node.path, isDir: true });
                  setRenameValue(node.path);
                  setFormError(null);
                }}
                className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded"
              >
                <Edit3 className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                title={`Delete folder ${node.path}`}
                aria-label={`Delete folder ${node.path}`}
                onClick={() => handleDeleteFolderClick(node.path)}
                className="p-1 text-slate-400 hover:text-rose-500 rounded"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          {!isCollapsed && (
            <div className="relative">
              <div
                aria-hidden="true"
                style={{ left: `${indentPx + 7}px` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-slate-200/80 dark:bg-slate-800"
              />
              {node.children.length === 0 ? (
                <div
                  style={{ paddingLeft: `${indentPx + 18}px` }}
                  className="py-1 pr-2 text-[11px] italic text-slate-400 dark:text-slate-500"
                >
                  Empty folder
                </div>
              ) : (
                node.children.map((child) => renderNode(child, depth + 1))
              )}
            </div>
          )}
        </div>
      );
    }

    const isActive = activeFilePath === node.path;
    const isEntry = entryFilePath === node.path;
    const isDirty = dirtyPaths.has(node.path);
    const errCount = errorCountByFile.get(node.path) ?? 0;

    return (
      <div
        key={`file:${node.path}`}
        className={`group flex items-center justify-between gap-1 pr-1.5 transition-colors ${
          isActive
            ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200'
            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectFile(node.path)}
          style={{ paddingLeft: `${indentPx + 10}px` }}
          className="flex-1 min-w-0 flex items-center gap-1.5 py-1.5 text-left text-xs font-mono"
        >
          {renderFileIcon(node.path)}
          <span className="truncate">{node.name}</span>
          {isDirty && (
            <span className="text-amber-500 font-bold shrink-0" title="Modified">
              *
            </span>
          )}
          {isEntry && (
            <span className="text-[10px] font-sans font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
              entry
            </span>
          )}
          {errCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5 text-[10px] font-sans font-semibold text-rose-500 shrink-0"
              title={`${errCount} problem(s)`}
            >
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
              <span className="tabular-nums">{errCount}</span>
            </span>
          )}
        </button>

        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 focus-within:opacity-100 shrink-0">
          {acceptsEntry(node.path) && !isEntry && (
            <button
              type="button"
              title={`Set ${node.path} as entry file`}
              aria-label={`Set ${node.path} as entry file`}
              onClick={() => onSetEntryFile(node.path)}
              className="p-1 text-slate-400 hover:text-indigo-500 rounded"
            >
              <Play className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            title={`Duplicate ${node.path}`}
            aria-label={`Duplicate ${node.path}`}
            onClick={() => onDuplicateFile(node.path)}
            className="p-1 text-slate-400 hover:text-indigo-500 rounded"
          >
            <CopyPlus className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            title={`Rename ${node.path}`}
            aria-label={`Rename ${node.path}`}
            onClick={() => {
              setRenamingNode({ path: node.path, isDir: false });
              setRenameValue(node.path);
              setFormError(null);
            }}
            className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white rounded"
          >
            <Edit3 className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            title={`Delete ${node.path}`}
            aria-label={`Delete ${node.path}`}
            onClick={() => onDeleteFile(node.path)}
            className="p-1 text-slate-400 hover:text-rose-500 rounded"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Project Explorer"
      onDragEnter={handleExplorerDragEnter}
      onDragOver={handleExplorerDragOver}
      onDragLeave={handleExplorerDragLeave}
      onDrop={(e) => void handleExplorerDrop(e)}
      className={`ide-file-explorer holo-card relative min-w-0 flex flex-col rounded-2xl overflow-hidden transition-colors ${
        isDraggingOver ? '!border-sky-400 ring-2 ring-sky-400/40' : ''
      }`}
    >
      {/* Sidebar Activity Switcher: Explorer | Search */}
      <div className="flex items-center border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-100/40 dark:bg-slate-900/40">
        <button
          type="button"
          onClick={() => onChangeSidebarTab('explorer')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
            sidebarTab === 'explorer'
              ? 'border-sky-400 text-indigo-700 dark:text-sky-300 bg-white/60 dark:bg-slate-900/60'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Explorer</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSidebarTab('search')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
            sidebarTab === 'search'
              ? 'border-sky-400 text-indigo-700 dark:text-sky-300 bg-white/60 dark:bg-slate-900/60'
              : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Search</span>
        </button>
      </div>

      {sidebarTab === 'explorer' ? (
        <>
          {/* Explorer Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/70 dark:border-slate-800/80 px-3 py-2">
            <span
              className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate tabular-nums"
              title={projectName}
            >
              Files ({files.length})
            </span>

            <div className="flex flex-wrap min-w-0 items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  createMode === 'file' ? setCreateMode(null) : openCreator('file')
                }
                aria-label="New File"
                title="New File (e.g. src/game/entities/hud.js)"
                className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <FilePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>File</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  createMode === 'folder' ? setCreateMode(null) : openCreator('folder')
                }
                aria-label="New Folder"
                title="New Folder (supports nested paths like src/game/entities)"
                className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Folder</span>
              </button>

              {allFolderPaths.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (collapsedDirs.size > 0) {
                      setCollapsedDirs(new Set());
                    } else {
                      setCollapsedDirs(new Set(allFolderPaths));
                    }
                  }}
                  aria-label={collapsedDirs.size > 0 ? 'Expand all folders' : 'Collapse all folders'}
                  title={collapsedDirs.size > 0 ? 'Expand all folders' : 'Collapse all folders'}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                >
                  {collapsedDirs.size > 0 ? (
                    <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Inline New File / Folder Creator */}
          {createMode && (
            <div className="border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-100/50 dark:bg-slate-900/50 p-2.5 space-y-1.5">
              <label
                htmlFor="ide-new-file-input"
                className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
              >
                {createMode === 'folder'
                  ? 'Folder Path (nested paths allowed)'
                  : 'File Path ('+fileExtensionsLabel+')'}
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="ide-new-file-input"
                  type="text"
                  value={newPathInput}
                  placeholder={
                    createMode === 'folder' ? 'src/game/entities' : 'src/game/helpers.js'
                  }
                  onChange={(e) => setNewPathInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleConfirmCreate();
                    if (e.key === 'Escape') {
                      setCreateMode(null);
                      setFormError(null);
                    }
                  }}
                  autoFocus
                  className="holo-input min-w-0 flex-1 rounded-lg px-2 py-1 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleConfirmCreate}
                  aria-label={createMode === 'folder' ? 'Create Folder' : 'Create File'}
                  className="holo-btn-primary rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0"
                >
                  Add
                </button>
              </div>
              {formError && (
                <p className="text-[11px] text-rose-500" role="alert">
                  {formError}
                </p>
              )}
            </div>
          )}

          {!createMode && formError && (
            <div
              className="px-3 py-1.5 text-[11px] text-rose-500 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2"
              role="alert"
            >
              <span>{formError}</span>
              <button
                type="button"
                aria-label="Dismiss error"
                onClick={() => setFormError(null)}
                className="text-slate-400 hover:text-slate-200 shrink-0"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}

          {importStatus && (
            <div className="px-3 py-2 text-[11px] border-b border-slate-200/70 dark:border-slate-800/80 flex items-start gap-2" role={importStatus.phase === 'error' ? 'alert' : 'status'} aria-live="polite">
              {importStatus.phase === 'done' ? <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" /> :
                importStatus.phase === 'error' ? <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden="true" /> :
                <span className="h-3.5 w-3.5 shrink-0 rounded-full border-2 border-sky-500 border-t-transparent animate-spin" aria-hidden="true" />}
              <span className="flex-1">{importStatus.message}</span>
              {(importStatus.phase === 'done' || importStatus.phase === 'error') && <button type="button" aria-label="Dismiss import status" onClick={() => setImportStatus(null)}><X className="h-3 w-3" aria-hidden="true" /></button>}
            </div>
          )}

          {/* Recursive Multi-Nested File Tree or Empty Dropzone */}
          <div className="relative py-1.5 min-h-[210px] max-h-[340px] overflow-y-auto overflow-x-hidden">
            {tree.length === 0 ? (
              <div className="holo-card-subtle mx-2.5 my-2 rounded-xl border border-dashed border-slate-300/80 dark:border-slate-700/80 px-3 py-5 text-center space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Project is empty
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Drop a folder here or create new files (.js, .css, .json, .html).
                </p>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => openCreator('file')}
                    className="holo-btn-primary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
                  >
                    <FilePlus className="h-3 w-3" aria-hidden="true" />
                    <span>New File</span>
                  </button>
                  <label className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <Upload className="h-3 w-3" aria-hidden="true" />
                    <span>Import Folder</span>
                    <input
                      type="file"
                      multiple
                      {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                      onChange={(e) => void handleFolderInputChange(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <>
                {tree.map((node) => renderNode(node, 0))}
              </>
            )}
                {resourceAssets && resourceAssets.length > 0 && (
                  <div className="mt-1.5 border-t border-slate-200/60 dark:border-slate-800/70 pt-1">
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Binary &amp; Asset Files ({resourceAssets.length})
                    </div>
                    {resourceAssets.map((asset) => {
                      const isSelected = selectedAssetPath === asset.descriptor.path;
                      return (
                        <div
                          key={`asset:${asset.descriptor.path}`}
                          className={`group flex items-center justify-between gap-1 pr-1.5 transition-colors ${
                            isSelected
                              ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-200'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectAsset?.(asset.descriptor.path)}
                            className="flex-1 min-w-0 flex items-center justify-between gap-1.5 pl-4 py-1 text-left text-[11px] font-mono"
                          >
                            <span className="truncate">{asset.descriptor.path}</span>
                            <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                              {formatBytesCompact(asset.descriptor.byteLength)}
                            </span>
                          </button>
                          {onRemoveAsset && (
                            <button
                              type="button"
                              aria-label={`Remove asset ${asset.descriptor.path}`}
                              title={`Remove ${asset.descriptor.path}`}
                              onClick={() => onRemoveAsset(asset.descriptor.path)}
                              className="p-1 text-slate-400 hover:text-rose-500 rounded shrink-0"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

            {isDraggingOver && (
              <div className="pointer-events-none absolute inset-1.5 z-20 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-sky-400 bg-indigo-50/90 dark:bg-indigo-950/90 backdrop-blur-md px-3 text-center">
                <FolderOpen className="h-6 w-6 text-indigo-600 dark:text-sky-300 mb-1" aria-hidden="true" />
                <div className="text-xs font-semibold text-indigo-900 dark:text-indigo-100">
                  Drop Folder or Files Here
                </div>
                <div className="text-[11px] text-indigo-700 dark:text-sky-300">
                  Supports nested folders (.js, .css, .json, .html)
                </div>
              </div>
            )}
          </div>

          {/* Drop / Import Folder Bar */}
          <div className="border-t border-slate-200/70 dark:border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2 bg-slate-100/40 dark:bg-slate-900/30">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Drop folder above or
            </span>
            <label className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
              <Upload className="h-3 w-3" aria-hidden="true" />
              <span>Import Folder</span>
              <input
                type="file"
                aria-label="Import folder into IDE"
                multiple
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                onChange={(e) => void handleFolderInputChange(e)}
                className="sr-only"
              />
            </label>
          </div>
        </>
      ) : (
        /* Multi-File Search Panel */
        <div className="flex flex-col min-h-[260px] max-h-[395px]">
          <div className="p-2.5 border-b border-slate-200/70 dark:border-slate-800/80 space-y-2">
            <div className="flex items-center gap-1">
              <label htmlFor="ide-project-search-input" className="sr-only">
                Search across all module files
              </label>
              <input
                id="ide-project-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across all files..."
                className="holo-input min-w-0 flex-1 rounded-lg px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                aria-pressed={caseSensitive}
                aria-label="Match Case"
                title="Match Case"
                onClick={() => setCaseSensitive((v) => !v)}
                className={`rounded border px-1.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  caseSensitive
                    ? 'border-indigo-500 bg-indigo-600/15 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Aa
              </button>
              <button
                type="button"
                aria-pressed={wholeWord}
                aria-label="Match Whole Word"
                title="Match Whole Word"
                onClick={() => setWholeWord((v) => !v)}
                className={`rounded border px-1.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  wholeWord
                    ? 'border-indigo-500 bg-indigo-600/15 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                W
              </button>
            </div>
            {searchQuery.trim().length > 0 && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {totalSearchMatches} {totalSearchMatches === 1 ? 'result' : 'results'} in{' '}
                {searchGroups.length} {searchGroups.length === 1 ? 'file' : 'files'}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
            {!searchQuery.trim() ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                Type a symbol, import path, CSS class, or key to search every file across nested folders.
              </div>
            ) : searchGroups.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                No matches found for "{searchQuery}".
              </div>
            ) : (
              searchGroups.map((group) => (
                <div key={group.filePath} className="py-1.5">
                  <div className="px-3 py-1 flex items-center justify-between gap-2 text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-200">
                    <span className="truncate">{group.filePath}</span>
                    <span className="text-slate-400 tabular-nums shrink-0">
                      {group.matches.length}
                    </span>
                  </div>
                  {group.matches.map((m, idx) => (
                    <button
                      key={`${group.filePath}_${m.line}_${m.column}_${idx}`}
                      type="button"
                      onClick={() => onSelectFile(group.filePath, m.line)}
                      className="w-full px-3 py-1 text-left font-mono text-[11px] text-slate-600 dark:text-slate-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-baseline gap-2"
                    >
                      <span className="text-slate-400 tabular-nums shrink-0">{m.line}:</span>
                      <span className="truncate">{m.lineText.trim()}</span>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {sidebarTab === 'explorer' && assetPanel}

      {/* Collapsible Custom Modules Switcher */}
      <div className="border-t border-slate-200/70 dark:border-slate-800/80">
        <div className="flex items-center justify-between px-3 py-2 bg-slate-100/40 dark:bg-slate-900/40">
          <button
            type="button"
            onClick={() => setModulesExpanded((v) => !v)}
            aria-expanded={modulesExpanded}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            {modulesExpanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            )}
            <span className="tabular-nums">Saved Modules ({customModules.length})</span>
          </button>

          <button
            type="button"
            onClick={onStartNewModule}
            aria-label="Create new game module"
            className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 dark:text-sky-400 hover:underline"
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            <span>New</span>
          </button>
        </div>

        {modulesExpanded && (
          <div className="divide-y divide-slate-200/50 dark:divide-slate-800/70 max-h-[160px] overflow-y-auto">
            {customModules.length === 0 ? (
              <div className="px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                Unsaved draft. Click Save Module when ready.
              </div>
            ) : (
              customModules.map((mod) => (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onLoadModule(mod)}
                  className={`w-full px-3 py-2 text-left transition-colors ${
                    editingModuleId === mod.id
                      ? 'bg-indigo-500/12 dark:bg-sky-500/12'
                      : 'hover:bg-slate-100/60 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {mod.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                    {getFrameworkInfo(mod.framework).name} ·{' '}
                    {(mod.files?.length ?? 1)} {(mod.files?.length ?? 1) === 1 ? 'file' : 'files'}
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {onImportModuleJson&&<div className="p-2.5 border-t border-slate-200/70 dark:border-slate-800/80">
          <label className="holo-btn-secondary inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Import Module JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              onChange={onImportModuleJson}
              className="sr-only"
            />
          </label>
        </div>}
      </div>
    </aside>
  );
}
