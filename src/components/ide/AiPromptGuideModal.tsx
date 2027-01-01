import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, Sparkles, X } from 'lucide-react';
import { ITEM_TYPE_CATALOG } from '../../data/seedStudySet';
import { buildStudyVerseAiPrompt, buildSessionGameAiPrompt, buildAdventureGameAiPrompt, buildIndependentGameAiPrompt, getFrameworkContractSummary, ITEM_CONTRACT_SPECS, resolveGamePromptProfile, type GamePromptProfile } from '../../engine/aiPromptGuide';
import { gameVisuals, type GameVisuals } from '../../engine/runtime/gameRenderingPrompt';
import { getSessionFrameworkGuide } from '../../engine/runtime/sessionAiPromptArchitecture';
import { getAdventureFrameworkContract } from '../../engine/runtime/adventureFrameworkPolicy';
import { getIndependentFrameworkContract } from '../../engine/runtime/independentFrameworkPolicy';
import { getSessionFrameworkContract } from '../../engine/runtime/sessionFrameworkPolicy';
import { listRegisteredPackages } from '../../engine/runtime/universal/packageRegistry';
import { getUniversalAssetCapabilities } from '../../engine/runtime/assets/assetFormatRegistry';
import { SessionItemSupport, StudyItemSupportPicker } from './StudyItemSupportPicker';
import type { GameFrameworkId, StudyItemType } from '../../types/study';

interface AiPromptGuideModalProps {
  open: boolean;
  initialFramework: GameFrameworkId;
  initialSupportedType: StudyItemType;
  integrationType?: 'standard_study' | 'study_session' | 'study_adventure' | 'independent';
  initialSupportedTypes?: readonly StudyItemType[];
  onClose: () => void;
}

export function AiPromptGuideModal({
  open,
  initialFramework,
  initialSupportedType,
  integrationType = 'standard_study',
  initialSupportedTypes,
  onClose,
}: AiPromptGuideModalProps) {
  const session = integrationType === 'study_session';
  const adventure = integrationType === 'study_adventure';
  const independent = integrationType === 'independent';
  const multiType = session || adventure;
  const framework: GameFrameworkId = 'vanilla';
  const [adventureTypes, setAdventureTypes] = useState<StudyItemType[]>(() => [
    ...(initialSupportedTypes?.length ? initialSupportedTypes : [initialSupportedType]),
  ]);
  const [supportedType, setSupportedType] = useState<StudyItemType>(initialSupportedType);
  const [visuals, setVisuals] = useState<GameVisuals>('auto');
  const [gameConcept, setGameConcept] = useState('');
  const [requestedProfile, setRequestedProfile] = useState<GamePromptProfile>('framework');
  const profile = resolveGamePromptProfile(framework, supportedType, multiType || independent ? 'framework' : requestedProfile);
  const [copied, setCopied] = useState(false);

  // Synchronize the newly opened guide before paint, while retaining the
  // user's concept text and profile across close/reopen.
  useLayoutEffect(() => {
    if (open) {
      setSupportedType(initialSupportedType);
      setAdventureTypes([...(initialSupportedTypes?.length ? initialSupportedTypes : [initialSupportedType])]);
      setCopied(false);
    }
  }, [open, initialSupportedType, initialSupportedTypes]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const promptText = useMemo(
    () =>
      independent
        ? buildIndependentGameAiPrompt({ framework, gameConcept, visuals })
        : adventure
        ? buildAdventureGameAiPrompt({ framework, supportedTypes: adventureTypes, gameConcept, visuals })
        : session
        ? buildSessionGameAiPrompt({ framework, gameConcept, visuals })
        : buildStudyVerseAiPrompt({
            framework,
            supportedType,
            gameConcept,
            visuals,
            profile,
          }),
    [framework, supportedType, gameConcept, visuals, profile, session, adventure, independent, adventureTypes]
  );

  useEffect(() => setCopied(false), [promptText]);

  const fwContract = useMemo(
    () =>
      independent
        ? getIndependentFrameworkContract(framework)
        : adventure
        ? getAdventureFrameworkContract(framework)
        : session
        ? getSessionFrameworkContract(framework)
        : getFrameworkContractSummary(framework),
    [framework, session, adventure, independent]
  );
  const itemSpec = ITEM_CONTRACT_SPECS[supportedType];
  const runtimeGuide = getSessionFrameworkGuide(framework);
  const htmlEntry = profile === 'html_module';
  const packageCount = listRegisteredPackages().filter(pkg => !htmlEntry || pkg.compatibleWithHtmlEntry).length;
  const formatCount = getUniversalAssetCapabilities().length;

  if (!open || typeof document === 'undefined') return null;

  const handleCopyPrompt = async () => {
    let success = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(promptText);
        success = true;
      }
    } catch {
      success = false;
    }

    if (!success) {
      try {
        const el = document.createElement('textarea');
        el.value = promptText;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        success = document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        success = false;
      }
    }

    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      setCopied(false);
    }
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([promptText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = independent
      ? 'studyverse-independent-ai-prompt.md'
      : adventure
      ? 'studyverse-adventure-ai-prompt.md'
      : session
      ? 'studyverse-session-ai-prompt.md'
      : `studyverse-${framework}-${supportedType}-ai-prompt.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-prompt-guide-title"
      onClick={onClose}
    >
      <div
        className="holo-modal w-full max-w-4xl max-h-[90dvh] min-w-0 flex flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 dark:border-slate-800/80 px-5 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="holo-emblem flex h-9 w-9 items-center justify-center rounded-xl text-white shrink-0">
              <Sparkles className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="ai-prompt-guide-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 truncate"
              >
                AI Prompt Guide —{' '}
                {independent
                  ? 'Independent Games (Study-Free)'
                  : adventure
                  ? 'Study Adventure / RPG'
                  : session
                  ? 'Study Session Games'
                  : 'StudyVerse Game Compatibility'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {independent
                  ? 'Generate standalone fullscreen games with optional local checkpoints and zero Study Set coupling.'
                  : 'Generate adaptive fullscreen games with the correct StudyVerse runtime contract.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close AI Prompt Guide"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        {/* Configuration Controls */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-100/40 dark:bg-slate-900/40 px-5 py-3.5 shrink-0">
          <div className="md:col-span-4">
            <label htmlFor="ai-guide-visuals" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Game visuals
            </label>
            <select
              id="ai-guide-visuals"
              aria-describedby="ai-guide-visuals-hint"
              disabled={htmlEntry}
              value={htmlEntry ? 'auto' : visuals}
              onChange={event => setVisuals(event.target.value as GameVisuals)}
              className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {gameVisuals.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
            <p id="ai-guide-visuals-hint" className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {htmlEntry ? 'Switch to the PlayCanvas profile to choose game visuals.' : gameVisuals.find(item => item.value === visuals)?.hint}
            </p>
          </div>

          {independent ? (
            <div className="md:col-span-4 text-xs space-y-1">
              <span className="font-semibold">Study item coupling</span>
              <p>No study items (study-free)</p>
            </div>
          ) : session ? (
            <div className="md:col-span-4"><SessionItemSupport /></div>
          ) : adventure ? (
            <div className="md:col-span-4 text-xs space-y-1"><span className="font-semibold">Supported study item types</span><p>{adventureTypes.map(t=>ITEM_CONTRACT_SPECS[t].label).join(', ')}</p></div>
          ) : (
            <div className="md:col-span-4">
              <label
                htmlFor="ai-guide-item-type"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Study Item Type (1 per game)
              </label>
              <select
                id="ai-guide-item-type"
                value={supportedType}
                onChange={(e) => setSupportedType(e.target.value as StudyItemType)}
                className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                {ITEM_TYPE_CATALOG.map((item) => (
                  <option key={item.type} value={item.type}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="md:col-span-4">
            <label
              htmlFor="ai-guide-concept"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Game Idea / Theme (Optional)
            </label>
            <input
              id="ai-guide-concept"
              type="text"
              value={gameConcept}
              onChange={(e) => setGameConcept(e.target.value)}
              placeholder="e.g., Car Parking, Harbor Boat, Jump Shot"
              className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        {independent ? (
          <div className="px-5 py-3 border-b border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-400">
            Independent runtime only. Runs without Study Sets, queues, answers, grading, or official learning records; optional checkpoints are persisted locally when allowed by the host.
          </div>
        ) : session ? (
          <p className="px-5 py-3 border-b border-slate-200/70 dark:border-slate-800/80 text-xs">
            The prompt includes controls and answer formats for every study item type. StudyVerse handles grading.
          </p>
        ) : adventure ? (
          <div className="px-5 py-3 space-y-2 border-b border-slate-200/70 dark:border-slate-800/80">
            <p className="text-xs font-semibold">Select supported item types</p>
            <StudyItemSupportPicker
              selectedTypes={adventureTypes}
              onSelectType={type => setAdventureTypes(prev => prev.includes(type)
                ? prev.length === 1 ? prev : prev.filter(t => t !== type)
                : [...prev, type])}
            />
            <p className="text-xs">Adventure runtime only. Private grading keys and durable saves stay owned by StudyVerse.</p>
          </div>
        ) : (
          <div className="border-b border-slate-200/70 dark:border-slate-800/80 px-5 py-3 space-y-1.5">
            <label htmlFor="ai-guide-profile" className="block text-xs font-semibold">Entry / Runtime Profile</label>
            <select id="ai-guide-profile" value={profile} onChange={e=>setRequestedProfile(e.target.value as GamePromptProfile)} className="holo-input w-full rounded-xl px-3 py-2 text-xs">
              <option value="framework">PlayCanvas with Vanilla JavaScript</option>
              <option value="html_module">HTML interface only</option>
            </select>
            <p className="text-xs text-slate-500 dark:text-slate-400">PlayCanvas draws the scene and effects. HTML keeps controls and questions accessible. The HTML-only profile cannot import the game engine.</p>
          </div>
        )}
        {/* Live Contract Quick Reference */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-b border-slate-200/70 dark:border-slate-800/80 px-5 py-3 bg-indigo-500/5 dark:bg-sky-500/8 text-xs shrink-0">
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-slate-700 dark:text-slate-300">
              Entry point
            </div>
            <code className="block break-words rounded-xl bg-slate-950/90 border border-slate-800 px-2.5 py-1.5 font-mono text-[11px] text-emerald-300">
              {profile==='html_module'?'Local external module script + GameSDK.module':fwContract.signature}
            </code>
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold text-slate-700 dark:text-slate-300">
              Exact {independent || adventure ? 'Bridge' : 'Submit'} Contract ({independent ? 'Independent' : adventure ? 'Adventure' : session ? 'Session' : itemSpec.label})
            </div>
            <code className="block break-words rounded-xl bg-slate-950/90 border border-slate-800 px-2.5 py-1.5 font-mono text-[11px] text-sky-300">
              {independent
                ? 'ctx.requestSaveCheckpoint(state) / ctx.requestExit()'
                : adventure
                ? 'ctx.requestSaveCheckpoint(world) / ctx.requestActivity()'
                : session
                ? 'ctx.submit(answer, state.revision)'
                : profile === 'html_module'
                ? `GameSDK.module.submitAnswer({ item_id: item.id, response: ${itemSpec.submitPayload} })`
                : `submit(${itemSpec.submitPayload})`}
            </code>
          </div>
        </div>

        <section className="px-5 py-3 space-y-1.5 border-b border-slate-200/70 dark:border-slate-800/80 text-xs" aria-label="Universal runtime capabilities">
          <p className="font-semibold">
            {htmlEntry ? 'HTML Module SDK' : runtimeGuide.label} · {packageCount} offline {packageCount === 1 ? 'package' : 'packages'} · {formatCount} validated asset formats
          </p>
          <p className="leading-relaxed">{htmlEntry ? 'Use accessible HTML for controls, menus and questions. Choose PlayCanvas for game scenes and effects.' : runtimeGuide.supports}</p>
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">{htmlEntry ? 'Keep scripts and styles local and external to the markup. Bundled game engines require the JavaScript profile.' : runtimeGuide.restrictions}</p>
        </section>

        {/* Prompt Body */}
        <div className="min-w-0 p-5">
          <label htmlFor="ai-prompt-preview" className="sr-only">
            Generated AI Prompt Guide
          </label>
          <textarea
            id="ai-prompt-preview"
            readOnly
            value={promptText}
            rows={16}
            className="w-full h-full min-h-[320px] rounded-xl border border-slate-300/60 dark:border-slate-700/80 bg-[#090E1C] p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-400 focus:outline-none"
          />
        </div>

        </div>
        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-slate-800/80 px-5 py-3.5 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Includes platform graphics, offline assets, responsive layout and the selected game’s runtime requirements.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download .md</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copied Prompt!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy AI Prompt</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
