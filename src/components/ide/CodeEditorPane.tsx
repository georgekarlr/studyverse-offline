import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Copy,
  FileCode2,
  FileJson,
  FileText,
  Play,
  Replace,
  RotateCcw,
  Search,
  Sparkles,
  WrapText,
  X,
} from 'lucide-react';
import {
  duplicateCurrentLine,
  formatCodeContent,
  toggleLineComment,
  tokenizeCodeLines,
  type SyntaxTokenType,
} from '../../engine/ideHelpers';
import {
  getFileLanguage,
  isScriptFile,
  type ProjectDiagnostic,
} from '../../engine/multiFileBundler';
import type { GameModuleFile } from '../../types/study';
import type { UniversalDraftAsset } from '../../engine/runtime/assets/universalSessionDraft';
import { formatBytesCompact } from '../../persistence/projectContent/quotaManager';

interface CodeEditorPaneProps {
  openTabs: string[];
  activeFile: GameModuleFile | null;
  activeAsset?: UniversalDraftAsset | null;
  onRemoveActiveAsset?: (path: string) => void;
  totalFilesCount: number;
  entryFilePath: string;
  dirtyPaths: Set<string>;
  diagnostics: ProjectDiagnostic[];
  jumpToLineRequest?: { filePath: string; line: number; tick: number } | null;
  acceptsEntry?: (path: string) => boolean;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onCloseOtherTabs: (keepPath: string) => void;
  onChangeContent: (path: string, nextContent: string) => void;
  onSetEntryFile: (path: string) => void;
  onResetProject: () => void;
  onSaveModule: () => void;
  onRunStage: () => void;
}

const TOKEN_CLASSES: Record<SyntaxTokenType, string> = {
  plain: 'text-slate-100',
  keyword: 'text-violet-300',
  string: 'text-emerald-300',
  comment: 'text-slate-500 italic',
  number: 'text-amber-300',
  tag: 'text-cyan-300',
  property: 'text-sky-300',
  operator: 'text-slate-400',
};

const AUTO_PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
  '`': '`',
};

function TabFileIcon({ path }: { path: string }) {
  const lang = getFileLanguage(path);
  if (lang === 'json') {
    return <FileJson className="h-3.5 w-3.5 text-amber-400 shrink-0" aria-hidden="true" />;
  }
  if (lang === 'css') {
    return <FileText className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />;
  }
  if (lang === 'html') {
    return <FileCode2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />;
  }
  return <FileCode2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" aria-hidden="true" />;
}

function getLineOffsetRange(content: string, targetLine: number): { start: number; end: number } {
  const lines = content.split('\n');
  const clamped = Math.max(1, Math.min(targetLine, lines.length));
  let offset = 0;
  for (let i = 0; i < clamped - 1; i++) {
    offset += lines[i].length + 1;
  }
  return {
    start: offset,
    end: offset + (lines[clamped - 1]?.length ?? 0),
  };
}

export function CodeEditorPane({
  openTabs,
  activeFile,
  activeAsset,
  onRemoveActiveAsset,
  totalFilesCount,
  entryFilePath,
  dirtyPaths,
  diagnostics,
  jumpToLineRequest,
  acceptsEntry = isScriptFile,
  onSelectTab,
  onCloseTab,
  onCloseOtherTabs,
  onChangeContent,
  onSetEntryFile,
  onResetProject,
  onSaveModule,
  onRunStage,
}: CodeEditorPaneProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const [wordWrap, setWordWrap] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [scrollTop, setScrollTop] = useState(0);
  const [copied, setCopied] = useState(false);

  // In-file Find & Replace state
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  const activePath = activeFile?.path ?? '';
  const activeContent = activeFile?.content ?? '';
  const fileLang = getFileLanguage(activePath || 'main.js');
  const lines = useMemo(() => activeContent.split('\n'), [activeContent]);
  const highlightedLines = useMemo(
    () => tokenizeCodeLines(activeContent, fileLang),
    [activeContent, fileLang]
  );

  const activeDiagnostics = useMemo(
    () => (activePath ? diagnostics.filter((d) => d.filePath === activePath) : []),
    [diagnostics, activePath]
  );

  const diagLineSet = useMemo(() => {
    const set = new Set<number>();
    for (const d of activeDiagnostics) {
      if (d.line) set.add(d.line);
    }
    return set;
  }, [activeDiagnostics]);

  const inFileMatches = useMemo(() => {
    if (!activePath || !findOpen || !findQuery) return [] as Array<{ start: number; end: number }>;
    const hay = findCaseSensitive ? activeContent : activeContent.toLowerCase();
    const needle = findCaseSensitive ? findQuery : findQuery.toLowerCase();
    const list: Array<{ start: number; end: number }> = [];
    let pos = 0;
    while (pos <= hay.length - needle.length) {
      const idx = hay.indexOf(needle, pos);
      if (idx === -1) break;
      list.push({ start: idx, end: idx + needle.length });
      pos = idx + Math.max(1, needle.length);
    }
    return list;
  }, [activePath, findOpen, findQuery, findCaseSensitive, activeContent]);

  useEffect(() => {
    if (activeMatchIdx >= inFileMatches.length) {
      setActiveMatchIdx(0);
    }
  }, [inFileMatches.length, activeMatchIdx]);

  const updateCursorFromElement = (el: HTMLTextAreaElement) => {
    const pos = el.selectionStart ?? 0;
    const before = el.value.slice(0, pos);
    const split = before.split('\n');
    setCursorPos({
      line: split.length,
      col: (split[split.length - 1]?.length ?? 0) + 1,
    });
  };

  const syncAllScroll = () => {
    const el = textareaRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    if (gutterRef.current) {
      gutterRef.current.scrollTop = el.scrollTop;
    }
    if (highlightRef.current) {
      highlightRef.current.scrollTop = el.scrollTop;
      highlightRef.current.scrollLeft = el.scrollLeft;
    }
  };

  const jumpToLine = (lineNum: number) => {
    const el = textareaRef.current;
    if (!el || !activeFile) return;
    const { start, end } = getLineOffsetRange(activeContent, lineNum);
    el.focus();
    el.setSelectionRange(start, end);
    const lineHeight = 24;
    const targetScroll = Math.max(0, (lineNum - 4) * lineHeight);
    el.scrollTop = targetScroll;
    syncAllScroll();
    updateCursorFromElement(el);
  };

  useEffect(() => {
    if (!jumpToLineRequest || !activePath) return;
    if (jumpToLineRequest.filePath !== activePath) return;
    const raf = requestAnimationFrame(() => {
      jumpToLine(jumpToLineRequest.line);
    });
    return () => cancelAnimationFrame(raf);
  }, [jumpToLineRequest, activePath]);

  const jumpToMatch = (index: number) => {
    if (inFileMatches.length === 0 || !textareaRef.current || !activeFile) return;
    const wrapped = (index + inFileMatches.length) % inFileMatches.length;
    setActiveMatchIdx(wrapped);
    const match = inFileMatches[wrapped];
    const el = textareaRef.current;
    el.focus();
    el.setSelectionRange(match.start, match.end);
    const lineNum = activeContent.slice(0, match.start).split('\n').length;
    el.scrollTop = Math.max(0, (lineNum - 4) * 24);
    syncAllScroll();
    updateCursorFromElement(el);
  };

  const handleReplaceOne = () => {
    if (inFileMatches.length === 0 || !activeFile) return;
    const idx = Math.min(activeMatchIdx, inFileMatches.length - 1);
    const match = inFileMatches[idx];
    const nextContent =
      activeContent.slice(0, match.start) +
      replaceQuery +
      activeContent.slice(match.end);
    onChangeContent(activePath, nextContent);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      const caret = match.start + replaceQuery.length;
      textareaRef.current.setSelectionRange(caret, caret);
      updateCursorFromElement(textareaRef.current);
    });
  };

  const handleReplaceAll = () => {
    if (!findQuery || inFileMatches.length === 0 || !activeFile) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, findCaseSensitive ? 'g' : 'gi');
    const nextContent = activeContent.replace(regex, replaceQuery);
    onChangeContent(activePath, nextContent);
  };

  const handleFormatCode = () => {
    if (!activeFile) return;
    try {
      const formatted = formatCodeContent(activeContent, fileLang);
      onChangeContent(activePath, formatted);
    } catch {
      // Preserve invalid JSON so diagnostics keep showing exact parse error
    }
  };

  const handleToggleCommentShortcut = () => {
    if (!activeFile) return;
    const el = textareaRef.current;
    const start = el?.selectionStart ?? 0;
    const end = el?.selectionEnd ?? 0;
    const res = toggleLineComment(activeContent, start, end, fileLang);
    onChangeContent(activePath, res.nextCode);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(res.nextStart, res.nextEnd);
      updateCursorFromElement(textareaRef.current);
    });
  };

  const handleCopyFile = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard unavailable in restricted environment
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSaveModule();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      onRunStage();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen(true);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === '/') {
      e.preventDefault();
      handleToggleCommentShortcut();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      const el = e.currentTarget;
      const res = duplicateCurrentLine(el.value, el.selectionStart, el.selectionEnd);
      onChangeContent(activePath, res.nextCode);
      requestAnimationFrame(() => {
        el.selectionStart = res.nextStart;
        el.selectionEnd = res.nextEnd;
        updateCursorFromElement(el);
      });
      return;
    }

    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const val = el.value;

    // Bracket/Quote auto-closing
    if (!e.metaKey && !e.ctrlKey && !e.altKey && AUTO_PAIRS[e.key]) {
      const closing = AUTO_PAIRS[e.key];
      e.preventDefault();
      if (start !== end) {
        const wrapped = `${e.key}${val.slice(start, end)}${closing}`;
        const nextVal = val.slice(0, start) + wrapped + val.slice(end);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = start + 1;
          el.selectionEnd = end + 1;
          updateCursorFromElement(el);
        });
      } else {
        const nextVal = val.slice(0, start) + e.key + closing + val.slice(end);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 1;
          updateCursorFromElement(el);
        });
      }
      return;
    }

    // Backspace deletes empty matched pair
    if (e.key === 'Backspace' && start === end && start > 0) {
      const prevChar = val[start - 1];
      const nextChar = val[start];
      if (AUTO_PAIRS[prevChar] && AUTO_PAIRS[prevChar] === nextChar) {
        e.preventDefault();
        const nextVal = val.slice(0, start - 1) + val.slice(start + 1);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start - 1;
          updateCursorFromElement(el);
        });
        return;
      }
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const selectedBlock = val.slice(lineStart, end);
        const updatedBlock = selectedBlock
          .split('\n')
          .map((line) => (line.startsWith('  ') ? line.slice(2) : line.replace(/^\t/, '')))
          .join('\n');
        const nextVal = val.slice(0, lineStart) + updatedBlock + val.slice(end);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = lineStart;
          el.selectionEnd = lineStart + updatedBlock.length;
          updateCursorFromElement(el);
        });
      } else if (start === end) {
        const nextVal = val.slice(0, start) + '  ' + val.slice(end);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + 2;
          updateCursorFromElement(el);
        });
      } else {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const selectedBlock = val.slice(lineStart, end);
        const updatedBlock = selectedBlock
          .split('\n')
          .map((line) => `  ${line}`)
          .join('\n');
        const nextVal = val.slice(0, lineStart) + updatedBlock + val.slice(end);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = lineStart;
          el.selectionEnd = lineStart + updatedBlock.length;
          updateCursorFromElement(el);
        });
      }
      return;
    }

    if (e.key === 'Enter') {
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const currentLineBeforeCursor = val.slice(lineStart, start);
      const indentMatch = currentLineBeforeCursor.match(/^(\s*)/);
      const baseIndent = indentMatch ? indentMatch[1] : '';
      const opensBlock = /[{(\[]\s*$/.test(currentLineBeforeCursor);
      const nextIndent = opensBlock ? `${baseIndent}  ` : baseIndent;

      if (nextIndent.length > 0) {
        e.preventDefault();
        const insertText = `\n${nextIndent}`;
        const nextVal = val.slice(0, start) + insertText + val.slice(end);
        onChangeContent(activePath, nextVal);
        requestAnimationFrame(() => {
          el.selectionStart = el.selectionEnd = start + insertText.length;
          updateCursorFromElement(el);
        });
      }
    }
  };

  if (!activeFile) {
    return (
      <div className="ide-code-pane min-w-0 flex flex-col rounded-2xl border border-slate-200/80 dark:border-sky-400/20 bg-[#090E1C] text-slate-100 overflow-hidden shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0D1528] px-3 py-2 text-xs text-slate-400">
          <span>{totalFilesCount === 0 ? 'Empty Project (0 files)' : 'No File Open'}</span>
          <button
            type="button"
            onClick={onResetProject}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-sky-400 hover:bg-slate-800 hover:text-sky-300 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{totalFilesCount === 0 ? 'Generate Starter' : 'Reset Starter'}</span>
          </button>
        </div>

        <div className="flex flex-col items-center justify-center h-[410px] px-6 text-center space-y-3">
          <FileCode2 className="h-10 w-10 text-slate-600" aria-hidden="true" />
          <div className="space-y-1 max-w-md">
            <h3 className="text-sm font-semibold text-slate-200">
              {totalFilesCount === 0 ? 'Project is Empty' : 'No File Open in Editor'}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              {totalFilesCount === 0
                ? 'Drop a folder or import files into the Explorer, create a new script file, or generate the starter template.'
                : 'Select any file from the Explorer or press Ctrl/Cmd + P to open a file.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onResetProject}
            className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{totalFilesCount === 0 ? 'Generate Starter Files' : 'Reset Starter Files'}</span>
          </button>
        </div>

        <div className="border-t border-slate-800/90 bg-[#0D1528] px-3 py-1.5 flex items-center justify-between text-[11px] font-mono text-slate-500">
          <span>UTF-8</span>
          <span>{totalFilesCount} files in project</span>
        </div>
      </div>
    );
  }

  const pathSegments = activeFile.path.split('/').filter(Boolean);
  const activeLineTopPx = 12 + (cursorPos.line - 1) * 24 - scrollTop;

  return (
    <div className="ide-code-pane min-w-0 flex flex-col rounded-2xl border border-slate-200/80 dark:border-sky-400/20 bg-[#090E1C] text-slate-100 overflow-hidden shadow-lg">
      {/* Open File Tabs Strip */}
      <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#0D1528]">
        <div
          role="tablist"
          aria-label="Open module files"
          className="min-w-0 flex-1 flex items-center overflow-x-auto"
        >
          {openTabs.map((tabPath) => {
            const isActive = tabPath === activeFile.path;
            const isDirty = dirtyPaths.has(tabPath);
            const fileName = tabPath.split('/').pop() ?? tabPath;
            return (
              <div
                key={tabPath}
                title={tabPath}
                className={`flex items-center border-r border-slate-800/90 shrink-0 ${
                  isActive
                    ? 'bg-[#090E1C] text-white border-t-2 border-t-sky-400'
                    : 'bg-[#0D1528] text-slate-400 hover:text-slate-200 border-t-2 border-t-transparent'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectTab(tabPath)}
                  className="inline-flex items-center gap-1.5 pl-3 pr-2 py-2 font-mono text-xs whitespace-nowrap"
                >
                  <TabFileIcon path={tabPath} />
                  <span>{fileName}</span>
                  {isDirty && (
                    <span className="text-amber-400 font-bold" title="Unsaved changes">
                      *
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tabPath}`}
                  onClick={() => onCloseTab(tabPath)}
                  className="mr-1.5 rounded p-0.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>

        {openTabs.length > 1 && (
          <button
            type="button"
            onClick={() => onCloseOtherTabs(activeFile.path)}
            className="px-2.5 py-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0 border-l border-slate-800"
          >
            Close Others
          </button>
        )}
      </div>

      {/* Editor Sub-toolbar: Nested Path Breadcrumbs & Code Utilities */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0D1526] px-3 py-1.5 text-[11px] text-slate-400">
        <div className="flex items-center gap-1 min-w-0 font-mono overflow-hidden">
          {pathSegments.map((seg, i) => (
            <React.Fragment key={`${seg}_${i}`}>
              {i > 0 && <span className="text-slate-600">/</span>}
              <span
                className={
                  i === pathSegments.length - 1
                    ? 'text-slate-200 font-semibold truncate'
                    : 'text-slate-400 truncate'
                }
              >
                {seg}
              </span>
            </React.Fragment>
          ))}

          {activeFile.path === entryFilePath ? (
            <span className="ml-1.5 font-sans font-semibold text-indigo-400 shrink-0">
              · Entry Point
            </span>
          ) : acceptsEntry(activeFile.path) ? (
            <button
              type="button"
              onClick={() => onSetEntryFile(activeFile.path)}
              className="ml-1.5 inline-flex items-center gap-1 font-sans text-slate-400 hover:text-indigo-300 shrink-0"
            >
              <Play className="h-2.5 w-2.5" aria-hidden="true" />
              <span>Set Entry</span>
            </button>
          ) : null}
        </div>

        <div className="ide-code-tools flex min-w-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFindOpen((v) => !v)}
            aria-pressed={findOpen}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition-colors whitespace-nowrap ${
              findOpen
                ? 'bg-indigo-600/30 text-indigo-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>Find</span>
          </button>
          <button
            type="button"
            onClick={handleFormatCode}
            title="Format active file"
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>Format</span>
          </button>
          <button
            type="button"
            onClick={() => setWordWrap((w) => !w)}
            aria-pressed={wordWrap}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 transition-colors whitespace-nowrap ${
              wordWrap
                ? 'bg-indigo-600/30 text-indigo-300'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
            }`}
          >
            <WrapText className="h-3 w-3" aria-hidden="true" />
            <span>Wrap</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyFile()}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors whitespace-nowrap"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={onResetProject}
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-indigo-400 hover:bg-slate-800 hover:text-indigo-300 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset Starter</span>
          </button>
        </div>
      </div>

      {/* In-File Find & Replace Bar */}
      {findOpen && (
        <div className="border-b border-slate-800 bg-[#111A2E] px-3 py-2 flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
            <label htmlFor="ide-in-file-find" className="sr-only">
              Find in active file
            </label>
            <input
              id="ide-in-file-find"
              type="text"
              value={findQuery}
              autoFocus
              onChange={(e) => {
                setFindQuery(e.target.value);
                setActiveMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  jumpToMatch(e.shiftKey ? activeMatchIdx - 1 : activeMatchIdx + 1);
                }
                if (e.key === 'Escape') {
                  setFindOpen(false);
                }
              }}
              placeholder="Find..."
              className="w-36 sm:w-44 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              aria-pressed={findCaseSensitive}
              aria-label="Toggle Case Sensitive"
              onClick={() => setFindCaseSensitive((v) => !v)}
              className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                findCaseSensitive
                  ? 'border-indigo-500 bg-indigo-600/30 text-indigo-200'
                  : 'border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              Aa
            </button>
            <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
              {findQuery
                ? inFileMatches.length === 0
                  ? '0 results'
                  : `${activeMatchIdx + 1} of ${inFileMatches.length}`
                : '0 results'}
            </span>
            <button
              type="button"
              aria-label="Previous match"
              onClick={() => jumpToMatch(activeMatchIdx - 1)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next match"
              onClick={() => jumpToMatch(activeMatchIdx + 1)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <label htmlFor="ide-in-file-replace" className="sr-only">
              Replace with
            </label>
            <input
              id="ide-in-file-replace"
              type="text"
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              placeholder="Replace..."
              className="w-32 sm:w-36 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleReplaceOne}
              disabled={inFileMatches.length === 0}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
            >
              <Replace className="h-3 w-3" aria-hidden="true" />
              <span>Replace</span>
            </button>
            <button
              type="button"
              onClick={handleReplaceAll}
              disabled={inFileMatches.length === 0}
              className="rounded border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              All
            </button>
            <button
              type="button"
              aria-label="Close Find Bar"
              onClick={() => setFindOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Line-Numbered Syntax-Highlighted Editing Surface or Read-Only Resource Inspector */}
      {activeAsset ? (
        <div
          aria-label={`Read-only inspector for ${activeAsset.descriptor.path}`}
          className="relative flex flex-col justify-between h-[410px] min-w-0 bg-[#0B1120] p-5 text-slate-200 overflow-y-auto"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-400">
                  Read-Only Resource Asset
                </div>
                <div className="mt-1 font-mono text-sm font-semibold text-white break-all">
                  {activeAsset.descriptor.path}
                </div>
              </div>
              {onRemoveActiveAsset && (
                <button
                  type="button"
                  onClick={() => onRemoveActiveAsset(activeAsset.descriptor.path)}
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                >
                  Remove Resource
                </button>
              )}
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <dt className="text-[11px] text-slate-400">Media Type</dt>
                <dd className="mt-0.5 font-mono text-slate-100">{activeAsset.descriptor.mimeType}</dd>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <dt className="text-[11px] text-slate-400">Category &amp; Size</dt>
                <dd className="mt-0.5 font-mono text-slate-100 tabular-nums">
                  {activeAsset.descriptor.category} · {formatBytesCompact(activeAsset.descriptor.byteLength)}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 sm:col-span-2">
                <dt className="text-[11px] text-slate-400">SHA-256 Digest</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-slate-200 break-all">
                  {activeAsset.descriptor.sha256}
                </dd>
              </div>
              {activeAsset.descriptor.width !== undefined &&
                activeAsset.descriptor.height !== undefined && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    <dt className="text-[11px] text-slate-400">Dimensions</dt>
                    <dd className="mt-0.5 font-mono text-slate-100 tabular-nums">
                      {activeAsset.descriptor.width} × {activeAsset.descriptor.height}px
                    </dd>
                  </div>
                )}
              {activeAsset.descriptor.referencedPaths &&
                activeAsset.descriptor.referencedPaths.length > 0 && (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 sm:col-span-2">
                    <dt className="text-[11px] text-slate-400">Referenced Relative Assets</dt>
                    <dd className="mt-1 font-mono text-[11px] text-slate-300 space-y-0.5">
                      {activeAsset.descriptor.referencedPaths.map((ref) => (
                        <div key={ref}>{ref}</div>
                      ))}
                    </dd>
                  </div>
                )}
            </dl>

            <p className="text-xs leading-relaxed text-slate-400">
              Binary and auxiliary resources are loaded lazily through the scoped runtime asset broker rather than opened as UTF-8 source text. Access from game code with{' '}
              <code className="font-mono text-sky-300">
                window.StudyVerse.assets.getObjectUrl(&apos;{activeAsset.descriptor.path}&apos;)
              </code>{' '}
              or <code className="font-mono text-sky-300">readArrayBuffer(...)</code>.
            </p>
          </div>
        </div>
      ) : (
        <div className="ide-code-surface relative flex h-[410px] min-w-0 bg-[#0B1120] overflow-hidden">
          {/* Gutter with click-to-jump line numbers & error highlights */}
          <div
            ref={gutterRef}
            aria-hidden="true"
            className="select-none overflow-hidden border-r border-slate-800/90 bg-[#0D1526] px-2 py-3 text-right font-mono text-xs leading-6 text-slate-500 tabular-nums shrink-0 min-w-[46px]"
          >
            {lines.map((_, idx) => {
              const lineNumber = idx + 1;
              const isCurrent = lineNumber === cursorPos.line;
              const hasErr = diagLineSet.has(lineNumber);
              return (
                <div
                  key={idx}
                  onClick={() => jumpToLine(lineNumber)}
                  className={`cursor-pointer px-0.5 rounded-sm ${
                    hasErr
                      ? 'text-rose-400 font-semibold bg-rose-500/15'
                      : isCurrent
                      ? 'text-slate-200 font-medium'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {lineNumber}
                </div>
              );
            })}
          </div>

          {/* Overlay container for active-line tint + syntax highlight + transparent editable textarea */}
          <div className="relative flex-1 min-w-0 h-full overflow-hidden">
            {!wordWrap && (
              <div
                aria-hidden="true"
                style={{ top: `${activeLineTopPx}px` }}
                className="pointer-events-none absolute left-0 right-0 h-6 bg-slate-800/35"
              />
            )}

            <pre
              ref={highlightRef}
              aria-hidden="true"
              style={{ tabSize: 2 }}
              className={`pointer-events-none absolute inset-0 m-0 px-3.5 py-3 font-mono text-xs leading-6 tracking-normal overflow-hidden ${
                wordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
              }`}
            >
              {highlightedLines.map((lineTokens, lineIdx) => (
                <div key={lineIdx} className="min-h-6">
                  {lineTokens.length === 0
                    ? '\u200B'
                    : lineTokens.map((tok, tIdx) => (
                        <span key={tIdx} className={TOKEN_CLASSES[tok.type]}>
                          {tok.text}
                        </span>
                      ))}
                </div>
              ))}
            </pre>

            <textarea
              ref={textareaRef}
              id="ide-source-code"
              aria-label={`Code editor for ${activeFile.path}`}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              wrap={wordWrap ? 'soft' : 'off'}
              style={{ tabSize: 2 }}
              value={activeFile.content}
              onChange={(e) => {
                onChangeContent(activeFile.path, e.target.value);
                updateCursorFromElement(e.target);
              }}
              onScroll={syncAllScroll}
              onClick={(e) => updateCursorFromElement(e.currentTarget)}
              onKeyUp={(e) => updateCursorFromElement(e.currentTarget)}
              onKeyDown={handleKeyDown}
              className={`relative z-10 w-full h-full resize-none bg-transparent px-3.5 py-3 font-mono text-xs leading-6 tracking-normal text-transparent caret-white selection:bg-indigo-500/35 focus:outline-none ${
                wordWrap ? 'overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words' : 'overflow-auto whitespace-pre'
              }`}
            />
          </div>
        </div>
      )}

      {/* Inline File Diagnostics Strip */}
      {activeDiagnostics.length > 0 && (
        <div
          role="alert"
          className="border-t border-rose-500/40 bg-rose-950/50 px-3 py-2 flex items-start gap-2 text-xs text-rose-200 font-mono"
        >
          <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5 min-w-0">
            {activeDiagnostics.map((d, i) => (
              <div key={i} className="break-words">
                {d.line ? `Line ${d.line}: ` : ''}
                {d.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean Real Editor Status Strip */}
      <div className="border-t border-slate-800 bg-[#0F172A] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
        <div className="flex items-center gap-3">
          <span className="uppercase font-semibold text-slate-300">
            {activeAsset ? activeAsset.descriptor.category : fileLang}
          </span>
          <span>{activeAsset ? activeAsset.descriptor.mimeType : '2 Spaces'}</span>
          <span>{activeAsset ? 'Binary / Scoped' : 'UTF-8'}</span>
        </div>
        <div className="flex items-center gap-3">
          {activeAsset ? (
            <span>{formatBytesCompact(activeAsset.descriptor.byteLength)}</span>
          ) : (
            <>
              <span>
                Ln {cursorPos.line}, Col {cursorPos.col}
              </span>
              <span>{lines.length} lines</span>
              <span>{activeFile.content.length} chars</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
