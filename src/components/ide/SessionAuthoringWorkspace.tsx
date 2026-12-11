import type { StudyRepository } from '../../persistence/repository';
import { GameModulesIdeView } from '../views/GameModulesIdeView';

interface Props {
  owner?: string;
  repo?: StudyRepository;
  onModulesChanged?: () => void;
  registerNavigationGuard?: (guard: ((proceed: () => void) => void) | null) => void;
  sharedWorkspace?: boolean;
  onOpenStudyConfigurator?: () => void;
  canConfigureStudy?: boolean;
}

/** Compatibility delegate routing directly into the shared GameModulesIdeView workbench. */
export function SessionAuthoringWorkspace({
  owner = 'local',
  repo,
  onModulesChanged,
  registerNavigationGuard,
  sharedWorkspace = false,
  onOpenStudyConfigurator,
}: Props) {
  if (!repo) return null;
  const content = (
    <GameModulesIdeView
      owner={owner}
      integrationType="study_session"
      modules={[...repo.listSessionSourceProjects(), ...repo.listSessionRunnableProjects()]}
      sets={[]}
      repo={repo}
      onModulesChanged={() => onModulesChanged?.()}
      onOpenStudyConfigurator={() => onOpenStudyConfigurator?.()}
      registerNavigationGuard={registerNavigationGuard}
    />
  );
  return sharedWorkspace ? content : <div className="min-w-0">{content}</div>;
}
