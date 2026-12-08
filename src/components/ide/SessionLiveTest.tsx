import { useState } from 'react';
import type { LocalEngineSourceProject } from '../../engine/runtime/localEngineProject';
import type { RuntimeConsoleLevel } from '../../engine/runtime/runtimeTypes';
import type { SessionRequirements, StudyItemType } from '../../types/study';
import type { GameDevicePreset } from '../games/gameViewport';
import { CANONICAL_SEED_FIXTURE } from '../../data/seedStudySet';
import { LiveTestWindow, type LiveTestMode } from './LiveTestWindow';

interface Props {
  source: LocalEngineSourceProject;
  supportedTypes: readonly StudyItemType[];
  moduleName: string;
  sessionRequirements?: SessionRequirements | null;
  runRequest?: number;
  onRunStart?: () => void;
  onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
}

/** Compatibility wrapper delegating completely to the shared LiveTestWindow shell. */
export function SessionLiveTest({
  source,
  supportedTypes,
  moduleName,
  sessionRequirements,
  runRequest = 0,
  onRunStart,
  onConsole,
}: Props) {
  const [mode, setMode] = useState<LiveTestMode>('docked');
  const [windowOpen, setWindowOpen] = useState(false);
  const [windowMinimized, setWindowMinimized] = useState(false);
  const [stageViewport, setStageViewport] = useState<GameDevicePreset>('full');
  const [localRunTick, setLocalRunTick] = useState(0);
  const primaryType = supportedTypes[0] ?? 'multiple_choice';

  return (
    <LiveTestWindow
      integrationType="study_session"
      mode={mode}
      windowOpen={windowOpen}
      windowMinimized={windowMinimized}
      entryFile={source.entryFile ?? ''}
      supportedType={primaryType}
      supportedTypes={supportedTypes}
      sessionRequirements={sessionRequirements}
      selectedTestSource={`sample_${primaryType}`}
      compatibleLibraryItems={[]}
      activeTestItem={CANONICAL_SEED_FIXTURE.items[0]}
      itemKey={`session_delegate_${runRequest}_${localRunTick}`}
      runTick={runRequest + localRunTick}
      module={{
        id: 'session_preview_delegate',
        name: moduleName,
        bundle_name: null,
        description: '',
        game_type: 'study_session',
        framework: source.framework,
        supported_types: [...supportedTypes],
        session_requirements: sessionRequirements ?? undefined,
        installed: false,
        is_builtin: false,
        source_code: source.sourceCode,
        files: source.files,
        entry_file: source.entryFile,
        created_at: '',
        updated_at: '',
      }}
      autoRunLive={false}
      stageViewport={stageViewport}
      consoleEntries={[]}
      onChangeMode={setMode}
      onSetWindowOpen={setWindowOpen}
      onSetWindowMinimized={setWindowMinimized}
      onSelectTestSource={() => undefined}
      onToggleAutoRun={() => undefined}
      onChangeStageViewport={setStageViewport}
      onRunStage={() => {
        onRunStart?.();
        setLocalRunTick((t) => t + 1);
      }}
      onConsoleMessage={(entry) => onConsole?.(entry.level, entry.text)}
      onClearConsole={() => onRunStart?.()}
    />
  );
}
