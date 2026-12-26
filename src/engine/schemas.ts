import { z } from 'zod';
import { ACTIVE_STUDY_ITEM_TYPES } from '../types/study';
import { GAME_INTEGRATION_TYPE_IDS } from './gameIntegrationTypes';

const ExplanationSchema = z
  .object({
    general: z.string().optional(),
  })
  .optional();

export const StudyItemTypeSchema = z.enum(ACTIVE_STUDY_ITEM_TYPES);
const StoredStudyItemTypeSchema = z.enum([...ACTIVE_STUDY_ITEM_TYPES, 'math_numeric', 'connect_dots'] as const);

const illustration = { image_asset_id: z.string().uuid().optional(), image_alt: z.string().max(240).optional(), image_local: z.literal(true).optional() };
const packedImage = z.object({
  id: z.string().uuid(), mime: z.enum(['image/png', 'image/jpeg', 'image/webp']), base64: z.string().min(1),
});

export const FlashcardSchema = z.object({
  item_type: z.literal('flashcard'),
  content: z.object({ ...illustration,
    front: z.string(),
    back: z.string(),
    back_image: z.object(illustration).optional(),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('completion'),
  }),
});

export const ChoiceOptionSchema = z.object({
  ...illustration,
  id: z.string().min(1),
  text: z.string(),
});

export const MultipleChoiceSchema = z.object({
  item_type: z.literal('multiple_choice'),
  content: z.object({ ...illustration,
    question: z.string(),
    options: z.array(ChoiceOptionSchema).min(2),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('single_choice'),
      correct_choice_id: z.string().min(1),
    }),
    explanation: ExplanationSchema,
  }),
});

const PartialCreditSchema = z.object({
  mode: z.enum(['proportional', 'exact_only']),
}).optional();

export const MultipleSelectSchema = z.object({
  item_type: z.literal('multiple_select'),
  content: z.object({ ...illustration,
    question: z.string(),
    options: z.array(ChoiceOptionSchema).min(2),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('multiple_select'),
      correct_choice_ids: z.array(z.string().min(1)).min(1),
    }),
    partial_credit_rules: PartialCreditSchema,
    explanation: ExplanationSchema,
  }),
});

const ArchivedMathNumericSchema = z.object({
  item_type: z.literal('math_numeric'),
  content: z.object({
    prompt: z.string(),
    unit: z.string().optional(),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('numeric'),
      expected: z.number().finite(),
      tolerance: z.number().finite().min(0),
    }),
    explanation: ExplanationSchema,
  }),
});

export const FillBlankSchema = z.object({
  item_type: z.literal('fill_blank'),
  content: z.object({ ...illustration,
    prompt: z.string(),
    blanks: z
      .array(
        z.object({
          id: z.string().min(1),
          placeholder: z.string().optional(),
        })
      )
      .min(1),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('exact_text'),
      expected: z.string(),
      case_sensitive: z.boolean().optional(),
      normalize_unicode: z.boolean().optional(),
      trim_whitespace: z.boolean().optional(),
    }),
    accepted_answers: z.array(z.string()).optional(),
    blanks_answers: z
      .array(
        z.object({
          blank_id: z.string().min(1),
          expected: z.string(),
          accepted_answers: z.array(z.string()).optional(),
        })
      )
      .optional(),
    explanation: ExplanationSchema,
  }),
});

export const ShortAnswerSchema = z.object({
  item_type: z.literal('short_answer'),
  content: z.object({ ...illustration, question: z.string(), placeholder: z.string().optional(), hint: z.string().optional() }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({ strategy: z.literal('exact_text'), expected: z.string(),
      case_sensitive: z.boolean().optional(), normalize_unicode: z.boolean().optional(), trim_whitespace: z.boolean().optional() }),
    accepted_answers: z.array(z.string()).optional(), explanation: ExplanationSchema,
  }),
});

export const MatchingSchema = z.object({
  item_type: z.literal('matching'),
  content: z.object({ ...illustration,
    left: z.array(z.object({ ...illustration, id: z.string().min(1), label: z.string() })).min(2),
    right: z.array(z.object({ ...illustration, id: z.string().min(1), label: z.string() })).min(2),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('matching_pairs'),
      correct_pairs: z
        .array(
          z.object({
            left: z.string().min(1),
            right: z.string().min(1),
          })
        )
        .min(2),
    }),
    partial_credit_rules: PartialCreditSchema,
    explanation: ExplanationSchema,
  }),
});

const ArchivedConnectDotsSchema = z.object({
  item_type: z.literal('connect_dots'),
  content: z.object({
    instructions: z.string(),
    points: z
      .array(
        z.object({
          id: z.string().min(1),
          x: z.number().finite(),
          y: z.number().finite(),
        })
      )
      .min(2),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('coordinate_pairs'),
    }),
    explanation: ExplanationSchema,
  }),
});

export const OrderingSchema = z.object({
  item_type: z.literal('ordering'),
  content: z.object({ ...illustration,
    prompt: z.string(),
    choices: z
      .array(
        z.object({
          id: z.string().min(1),
          ...illustration,
          label: z.string(),
        })
      )
      .min(2),
    hint: z.string().optional(),
  }),
  answer_key: z.object({
    grading_policy: z.literal('auto'),
    evaluator: z.object({
      strategy: z.literal('sequence_order'),
      correct_order: z.array(z.string().min(1)).min(2),
    }),
    partial_credit_rules: PartialCreditSchema,
    explanation: ExplanationSchema,
  }),
});

export const CanonicalStudyItemSchema = z.discriminatedUnion('item_type', [
  FlashcardSchema,
  MultipleChoiceSchema,
  MultipleSelectSchema,
  FillBlankSchema,
  ShortAnswerSchema,
  MatchingSchema,
  OrderingSchema,
]);

// Backups preserve old data without allowing retired formats into the active renderer.
const StoredStudyItemSchema = z.discriminatedUnion('item_type', [...CanonicalStudyItemSchema.options, ArchivedMathNumericSchema, ArchivedConnectDotsSchema]);

export const StudySetImportSchema = z.object({
  study_images: z.array(packedImage).max(100).optional(),
  items: z.array(z.unknown()).min(1, 'Study Set JSON must contain at least one item in "items".'),
  studyverse_metadata: z
    .object({
      schema_version: z.literal(1).optional(),
      title: z.string().optional(),
      description: z.string().optional(),
      subject: z.string().optional(),
      tags: z.array(z.string()).optional(),
      exported_at: z.string().optional(),
    })
    .optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  subject: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const UserPreferencesSchema = z.object({
  theme: z.enum(['dark', 'light']),
  sound_enabled: z.boolean(),
  reduced_motion: z.boolean(),
  default_timer_enabled: z.boolean(),
  default_timer_seconds: z.number().int().min(10).max(3600),
});

export const GameFrameworkIdSchema = z.enum(['vanilla']);

export const GameModuleFileSchema = z.object({
  path: z.string().min(1),
  content: z.string(),
});

export const RunnableAppManifestSchema = z.object({
  format: z.literal('studyverse-runnable-app'),
  version: z.literal(1),
  name: z.string().trim().min(1, 'Runnable app must include a name.'),
  bundle_name: z.string().nullable().optional().default(null),
  description: z.string().optional().default(''),
  framework: GameFrameworkIdSchema.optional().default('vanilla'),
  supported_types: z.array(StudyItemTypeSchema).min(1).max(1),
  built_at: z.string().optional(),
});

export const GameIntegrationTypeSchema = z.enum(GAME_INTEGRATION_TYPE_IDS);

export const SessionEncounterOptionSchema = z.enum(['standard', 'completion', 'mastery']);

export const SessionRequirementsSchema = z
  .object({
    progressionPolicy: z.enum(['any', 'continuous_only']),
    allowedEncounterModes: z.array(SessionEncounterOptionSchema).min(1),
    defaultEncounterMode: SessionEncounterOptionSchema,
    requiredCheckMode: z.literal('after_answering').optional(),
  })
  .strict()
  .superRefine((req, ctx) => {
    if (new Set(req.allowedEncounterModes).size !== req.allowedEncounterModes.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'session_requirements.allowedEncounterModes cannot contain duplicates.',
      });
    }
    if (!req.allowedEncounterModes.includes(req.defaultEncounterMode)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'session_requirements.defaultEncounterMode must be included in allowedEncounterModes.',
      });
    }
    if (req.progressionPolicy === 'continuous_only') {
      if (req.allowedEncounterModes.includes('standard')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Continuous-only session requirements cannot allow "standard" progression.',
        });
      }
      if (req.requiredCheckMode !== 'after_answering') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Continuous-only session requirements must require "after_answering" checking.',
        });
      }
    } else {
      if (!req.allowedEncounterModes.includes('standard')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Any-mode session requirements must allow "standard" progression.',
        });
      }
      if (req.requiredCheckMode !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Only continuous-only session modules may enforce requiredCheckMode.',
        });
      }
    }
  });

export const GameModuleBackupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  bundle_name: z.string().nullable(),
  description: z.string(),
  game_type: GameIntegrationTypeSchema.optional(),
  framework: GameFrameworkIdSchema.optional().default('vanilla'),
  supported_types: z.array(StoredStudyItemTypeSchema),
  installed: z.boolean(),
  is_builtin: z.boolean(),
  is_compiled_app: z.boolean().optional(),
  compiled_html: z.string().optional(),
  portable_package: z.string().max(3300512).optional(),
  source_code: z.string(),
  files: z.array(GameModuleFileSchema).optional(),
  entry_file: z.string().min(1).optional(),
  state_version: z.number().int().min(1).max(1000000).optional(),
  session_requirements: SessionRequirementsSchema.optional(),
  created_at: z.string(),
  updated_at: z.string(),
}).superRefine((mod, ctx) => {
  const gameType = mod.game_type ?? 'standard_study';
  if (gameType !== 'study_session' && mod.session_requirements !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Only Study Session game modules may declare session_requirements.',
    });
  }
  if (gameType === 'independent') {
    if (mod.supported_types.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Independent games cannot declare supported study item types.',
      });
    }
  } else if (mod.supported_types.length < 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Study game modules must support at least one study item type.',
    });
  }
});

export const FullLibraryBackupSchema = z.object({
  study_images: z.array(packedImage.extend({ study_set_id: z.string().min(1) })).optional(),
  backup_version: z.literal(1),
  app: z.literal('StudyVerse Offline'),
  exported_at: z.string(),
  preferences: UserPreferencesSchema,
  study_sets: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      description: z.string(),
      subject: z.string(),
      tags: z.array(z.string()),
      created_at: z.string(),
      updated_at: z.string(),
      last_studied_at: z.string().nullable(),
    })
  ),
  study_items: z.array(
    z.object({
      id: z.string().min(1),
      study_set_id: z.string().min(1),
      position: z.number().int().min(0),
      item_type: StoredStudyItemTypeSchema,
      data: StoredStudyItemSchema,
      created_at: z.string(),
      updated_at: z.string(),
    })
  ),
  item_revisions: z
    .array(
      z.object({
        id: z.string(),
        study_item_id: z.string(),
        study_set_id: z.string(),
        snapshot_json: z.string(),
        created_at: z.string(),
      })
    )
    .default([]),
  study_sessions: z
    .array(
      z.object({
        id: z.string(),
        study_set_id: z.string(),
        mode: z.enum([
          'flashcard_review',
          'standard_practice',
          'mixed_practice',
          'review_incorrect',
          'by_item_type',
          'custom',
        ]),
        total_items: z.number().int().min(0),
        completed_items: z.number().int().min(0),
        correct_items: z.number().int().min(0),
        average_score: z.number().min(0).max(1),
        started_at: z.string(),
        completed_at: z.string().nullable(),
      })
    )
    .default([]),
  study_attempts: z
    .array(
      z.object({
        id: z.string(),
        session_id: z.string(),
        study_set_id: z.string(),
        study_item_id: z.string(),
        item_type: StoredStudyItemTypeSchema,
        strategy: z.enum([
          'completion',
          'single_choice',
          'multiple_select',
          'numeric',
          'exact_text',
          'matching_pairs',
          'coordinate_pairs',
          'sequence_order',
        ]),
        user_response_json: z.string(),
        is_correct: z.boolean(),
        is_completion_only: z.boolean(),
        score: z.number().min(0).max(1),
        needs_review: z.boolean(),
        attempted_at: z.string(),
      })
    )
    .default([]),
  game_sessions: z
    .array(
      z.object({
        id: z.string(),
        study_set_id: z.string(),
        game_id: z.string().min(1),
        difficulty: z.enum(['casual', 'standard', 'mastery']),
        timed: z.boolean(),
        duration_seconds: z.number().min(0),
        score: z.number(),
        max_score: z.number(),
        accuracy: z.number().min(0).max(1),
        started_at: z.string(),
        completed_at: z.string(),
      })
    )
    .default([]),
  game_results: z
    .array(
      z.object({
        id: z.string(),
        game_session_id: z.string(),
        study_set_id: z.string(),
        game_id: z.string().min(1),
        high_score: z.number(),
        best_accuracy: z.number().min(0).max(1),
        plays_count: z.number().int().min(1),
        last_played_at: z.string(),
      })
    )
    .default([]),
  game_modules: z.array(GameModuleBackupSchema).optional(),
});
