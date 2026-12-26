import type { GameIntegrationType } from '../engine/gameIntegrationTypes';

export type { GameIntegrationType };

export type StudyItemType =
  | 'flashcard'
  | 'multiple_choice'
  | 'multiple_select'
  | 'fill_blank'
  | 'short_answer'
  | 'matching'
  | 'ordering';

export type EvaluatorStrategy =
  | 'completion'
  | 'single_choice'
  | 'multiple_select'
  | 'exact_text'
  | 'matching_pairs'
  | 'sequence_order';

export interface ChoiceOption extends StudyIllustration {
  id: string;
  text: string;
}

export interface BlankDefinition {
  id: string;
  placeholder?: string;
}

export interface MatchingEntry extends StudyIllustration {
  id: string;
  label: string;
}

export interface MatchingPair {
  left: string;
  right: string;
}

/** Historical backup-only data; not an active study item. */
interface ArchivedCoordinatePoint {
  id: string;
  x: number;
  y: number;
}

export interface OrderingChoice extends StudyIllustration {
  id: string;
  label: string;
}

export interface StudyIllustration {
  image_asset_id?: string;
  image_alt?: string;
  image_local?: true;
}

export interface StudyImage {
  id: string;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  bytes: Uint8Array;
}

export type PackedStudyImage = Omit<StudyImage, 'bytes'> & { base64: string };

export interface FlashcardItem {
  item_type: 'flashcard';
  content: StudyIllustration & {
    front: string;
    back: string;
    back_image?: StudyIllustration;
    hint?: string;
  };
  answer_key: {
    grading_policy: 'completion';
  };
}

export interface MultipleChoiceItem {
  item_type: 'multiple_choice';
  content: StudyIllustration & {
    question: string;
    options: ChoiceOption[];
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'single_choice';
      correct_choice_id: string;
    };
    explanation?: {
      general?: string;
    };
  };
}

export interface MultipleSelectItem {
  item_type: 'multiple_select';
  content: StudyIllustration & {
    question: string;
    options: ChoiceOption[];
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'multiple_select';
      correct_choice_ids: string[];
    };
    partial_credit_rules?: {
      mode: 'proportional' | 'exact_only';
    };
    explanation?: {
      general?: string;
    };
  };
}

interface ArchivedMathNumericItem {
  item_type: 'math_numeric';
  content: {
    prompt: string;
    unit?: string;
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'numeric';
      expected: number;
      tolerance: number;
    };
    explanation?: {
      general?: string;
    };
  };
}

export interface BlankAnswerConfig {
  blank_id: string;
  expected: string;
  accepted_answers?: string[];
}

export interface FillBlankItem {
  item_type: 'fill_blank';
  content: StudyIllustration & {
    prompt: string;
    blanks: BlankDefinition[];
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'exact_text';
      expected: string;
      case_sensitive?: boolean;
      normalize_unicode?: boolean;
      trim_whitespace?: boolean;
    };
    accepted_answers?: string[];
    blanks_answers?: BlankAnswerConfig[];
    explanation?: {
      general?: string;
    };
  };
}

export interface ShortAnswerItem {
  item_type: 'short_answer';
  content: StudyIllustration & { question: string; placeholder?: string; hint?: string };
  answer_key: {
    grading_policy: 'auto';
    evaluator: { strategy: 'exact_text'; expected: string; case_sensitive?: boolean; normalize_unicode?: boolean; trim_whitespace?: boolean };
    accepted_answers?: string[];
    explanation?: { general?: string };
  };
}

export const ACTIVE_STUDY_ITEM_TYPES = [
  'flashcard','multiple_choice','multiple_select','fill_blank','short_answer','matching','ordering',
] as const satisfies readonly StudyItemType[];
export const isActiveStudyItemType = (type: unknown): type is StudyItemType => ACTIVE_STUDY_ITEM_TYPES.some(t => t === type);

export interface MatchingItem {
  item_type: 'matching';
  content: StudyIllustration & {
    left: MatchingEntry[];
    right: MatchingEntry[];
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'matching_pairs';
      correct_pairs: MatchingPair[];
    };
    partial_credit_rules?: { mode: 'proportional' | 'exact_only' };
    explanation?: {
      general?: string;
    };
  };
}

interface ArchivedConnectDotsItem {
  item_type: 'connect_dots';
  content: {
    instructions: string;
    points: ArchivedCoordinatePoint[];
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'coordinate_pairs';
    };
    explanation?: {
      general?: string;
    };
  };
}

export interface OrderingItem {
  item_type: 'ordering';
  content: StudyIllustration & {
    prompt: string;
    choices: OrderingChoice[];
    hint?: string;
  };
  answer_key: {
    grading_policy: 'auto';
    evaluator: {
      strategy: 'sequence_order';
      correct_order: string[];
    };
    partial_credit_rules?: { mode: 'proportional' | 'exact_only' };
    explanation?: {
      general?: string;
    };
  };
}

export type CanonicalStudyItem =
  | FlashcardItem
  | MultipleChoiceItem
  | MultipleSelectItem
  | FillBlankItem
  | ShortAnswerItem
  | MatchingItem
  | OrderingItem;

/** Retired formats are accepted only in historical library backups. */
export type StoredStudyItemType = StudyItemType | 'math_numeric' | 'connect_dots';
export type StoredEvaluatorStrategy = EvaluatorStrategy | 'numeric' | 'coordinate_pairs';
export type StoredStudyItem = CanonicalStudyItem | ArchivedMathNumericItem | ArchivedConnectDotsItem;

export interface StudySet {
  id: string;
  title: string;
  description: string;
  subject: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  last_studied_at: string | null;
}

export interface StudyItemRecord {
  id: string;
  study_set_id: string;
  position: number;
  item_type: StudyItemType;
  data: CanonicalStudyItem;
  created_at: string;
  updated_at: string;
}

export type StoredStudyItemRecord = Omit<StudyItemRecord, 'item_type' | 'data'> & { item_type: StoredStudyItemType; data: StoredStudyItem };

export interface StudySetWithItems extends StudySet {
  items: StudyItemRecord[];
}

export interface ItemRevision {
  id: string;
  study_item_id: string;
  study_set_id: string;
  snapshot_json: string;
  created_at: string;
}

export type BuiltInGameModuleId = 'standard';

export type GameModuleId = BuiltInGameModuleId | (string & {});

export type GameId = GameModuleId;

export type GameFrameworkId = 'vanilla';

export type GameFileLanguage = 'js' | 'css' | 'json' | 'html';

export interface GameModuleFile {
  path: string;
  content: string;
}

export type SessionEncounterOption = 'standard' | 'completion' | 'mastery';

export type SessionProgressionPolicy = 'any' | 'continuous_only';

export interface SessionRequirements {
  progressionPolicy: SessionProgressionPolicy;
  allowedEncounterModes: SessionEncounterOption[];
  defaultEncounterMode: SessionEncounterOption;
  requiredCheckMode?: 'after_answering';
}

export interface GameModuleRecord {
  id: string;
  name: string;
  bundle_name: string | null;
  description: string;
  game_type: GameIntegrationType;
  framework: GameFrameworkId;
  supported_types: StudyItemType[];
  installed: boolean;
  is_builtin: boolean;
  is_compiled_app?: boolean;
  compiled_html?: string;
  portable_package?: string;
  source_code: string;
  files?: GameModuleFile[];
  entry_file?: string;
  state_version?: number;
  session_requirements?: SessionRequirements;
  created_at: string;
  updated_at: string;
}

export type StoredGameModuleRecord = Omit<GameModuleRecord, 'supported_types' | 'game_type'> & {
  supported_types: StoredStudyItemType[];
  game_type?: GameIntegrationType;
};

export interface RunnableAppManifest {
  format: 'studyverse-runnable-app';
  version: 1;
  name: string;
  bundle_name: string | null;
  description: string;
  framework: GameFrameworkId;
  supported_types: StudyItemType[];
  built_at: string;
}

export interface StudyQueueItem {
  queueKey: string;
  studySetId: string;
  studySetTitle: string;
  item: StudyItemRecord;
  included: boolean;
  moduleId: GameModuleId;
}

export type StudyModeType =
  | 'flashcard_review'
  | 'standard_practice'
  | 'mixed_practice'
  | 'review_incorrect'
  | 'by_item_type'
  | 'custom';

export type StudyLayoutMode = 'one_at_a_time' | 'paper_mode';

export type AnswerCheckMode = 'after_answering' | 'review_at_end';

export interface PracticeLaunchConfig {
  /** Presentation preferences for this run. Older checkpoints use defaults. */
  platform?: import('../engine/studyPlatform').StudyPlatformSettings;
  /** Reveal expected answers and explanations when grading is visible. */
  showCorrectAnswer?: boolean;
  /** Offer another round of valid submitted incorrect/partial responses. */
  repeatIncorrect?: boolean;
  /** Opt-in continuous study progression for compatible session games. */
  encounterMode?: 'completion' | 'mastery';
  /** Session-level choice; inactive until the session registry is ready. */
  sessionModuleId?:string;
  mode: StudyModeType;
  queue: StudyQueueItem[];
  shuffle: boolean;
  layout: StudyLayoutMode;
  itemsPerPage: number;
  checkMode: AnswerCheckMode;
  timerEnabled: boolean;
  timerSeconds: number;
}

export interface AdventureLaunchConfig {
  readonly moduleId: string;
  readonly resumeFromSave: boolean;
  readonly resetExistingSave: boolean;
  readonly expectedSaveRevision?:number|null;
  readonly selectedSetIds: readonly string[];
  readonly checkMode: AnswerCheckMode;
}

export interface IndependentLaunchConfig {
  readonly moduleId: string;
  readonly integrationType: 'independent';
  readonly allowSave: boolean;
  readonly resumeFromSave: boolean;
  readonly resetExistingSave: boolean;
  readonly expectedSaveRevision?: number | null;
}

export interface AdventureRewardSummary {
  readonly completedCount: number;
  readonly gradedCount: number;
  readonly correctCount: number;
  readonly avgAccuracy: number;
  readonly completionUnits: number;
  readonly gradedUnits: number;
}

export interface ActivityCompletionReceipt {
  readonly activityId: string;
  readonly moduleId: string;
  readonly integrationType: 'study_adventure';
  readonly sessionId: string;
  readonly completionFingerprint: string;
  readonly completedAt: string;
  readonly acknowledgedAt: string | null;
  readonly summary: AdventureRewardSummary;
}

export interface StudySessionRecord {
  id: string;
  study_set_id: string;
  mode: StudyModeType;
  total_items: number;
  completed_items: number;
  correct_items: number;
  average_score: number;
  started_at: string;
  completed_at: string | null;
}

export interface StudyAttemptRecord {
  id: string;
  session_id: string;
  study_set_id: string;
  study_item_id: string;
  item_type: StoredStudyItemType;
  strategy: StoredEvaluatorStrategy;
  user_response_json: string;
  is_correct: boolean;
  is_completion_only: boolean;
  score: number;
  needs_review: boolean;
  attempted_at: string;
}

export interface GameSessionRecord {
  id: string;
  study_set_id: string;
  game_id: GameId;
  difficulty: 'casual' | 'standard' | 'mastery';
  timed: boolean;
  duration_seconds: number;
  score: number;
  max_score: number;
  accuracy: number;
  started_at: string;
  completed_at: string;
}

export interface GameResultRecord {
  id: string;
  game_session_id: string;
  study_set_id: string;
  game_id: GameId;
  high_score: number;
  best_accuracy: number;
  plays_count: number;
  last_played_at: string;
}

export interface UserPreferences {
  theme: 'dark' | 'light';
  sound_enabled: boolean;
  reduced_motion: boolean;
  default_timer_enabled: boolean;
  default_timer_seconds: number;
}

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type LearnerAnswer =
  | { kind: 'flashcard'; reviewed: boolean }
  | { kind: 'single_choice'; choiceId: string }
  | { kind: 'multiple_select'; choiceIds: string[] }
  | { kind: 'exact_text'; answers: string[] }
  | { kind: 'matching_pairs'; pairs: MatchingPair[] }
  | { kind: 'sequence_order'; order: string[] };

export interface EvaluationResult {
  valid: boolean;
  isCorrect: boolean;
  isCompletionOnly: boolean;
  score: number; // strictly clamped 0..1
  feedback: string;
  correctAnswerDisplay: string;
  explanation?: string;
  details?: {
    correctCount?: number;
    totalCount?: number;
    missedIds?: string[];
    incorrectIds?: string[];
  };
}

export interface ItemProgressSummary {
  study_item_id: string;
  attempts: number;
  correct_count: number;
  best_score: number;
  last_score: number;
  needs_review: boolean;
  last_attempted_at: string;
}

export interface SetProgressSummary {
  study_set_id: string;
  attempted_items: number;
  completed_items: number;
  mastered_items: number;
  needs_review_count: number;
  average_accuracy: number;
  last_studied_at: string | null;
}

export interface ValidationIssue {
  field: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface StudySetExportBundle {
  study_images?: PackedStudyImage[];
  items: CanonicalStudyItem[];
  studyverse_metadata?: {
    schema_version: 1;
    title: string;
    description: string;
    subject: string;
    tags: string[];
    exported_at: string;
  };
}

export interface FullLibraryBackup {
  study_images?: Array<PackedStudyImage & { study_set_id: string }>;
  backup_version: 1;
  app: 'StudyVerse Offline';
  exported_at: string;
  preferences: UserPreferences;
  study_sets: StudySet[];
  study_items: StoredStudyItemRecord[];
  item_revisions: ItemRevision[];
  study_sessions: StudySessionRecord[];
  study_attempts: StudyAttemptRecord[];
  game_sessions: GameSessionRecord[];
  game_results: GameResultRecord[];
  game_modules?: StoredGameModuleRecord[];
}
