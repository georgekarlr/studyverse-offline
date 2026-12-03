# Universal Offline Game Renderer

## Goals and decisions

Support exactly seven active study types with a single reusable answer contract, without embedding individual game mechanics in Offline. Retire Math Numeric and Connect Dots throughout active authoring, study, game assignment, ordinary import/export and templates. Preserve previously saved records in backup-only storage rather than silently deleting personal content. No database migration, new difficulty levels, new gameplay UI, or game source changes.

## Cause and solution

Previously the HTML adapter accepted only Multiple Choice and Matching, the portable confirmation expected a single choice, and the custom game registry excluded Question and Answer. The two retired types still had active schemas and presentation branches. The solution is a universal host validator, public item projection, seven-type registry and backup-only legacy schemas. The existing evaluator remains the authority for correctness and grading.

| Before | After |
|---|---|
| Nine recognized types, seven offered in picker | Seven active types; retired data is backup-only |
| Multiple Choice / Matching HTML decoder | Canonical answer contract for all seven types |
| Portable single-choice confirmation | Type-aware answer summary and trusted confirmation |
| Q&A standard only | Q&A game assignment and starters |

## Architecture

```mermaid
flowchart TD
  A[Seven active Study Item types] --> B[Public content projection]
  B --> C[Local HTML or framework sandbox]
  B --> D[Isolated portable renderer]
  C --> E[Shared answer validation]
  D --> F[Trusted learner confirmation]
  F --> E
  E --> G[Existing evaluator and progress host]
  H[Archived historical records] --> I[Full-library backup and restore]
```

## Specific logic

Local HTML games call GameSDK.module.getItem() and submitAnswer({item_id, response}). The response is the canonical LearnerAnswer: flashcard/reviewed, single_choice/choiceId, multiple_select/choiceIds, exact_text/answers (Q&A one; fill blank one per blank), matching_pairs/pairs, sequence_order/order. Existing value-only and pairs-only submissions remain supported. The validator rejects mismatched item IDs/types, unknown choice IDs, duplicate selections, incomplete matching/order/text answers and retired types. A game acknowledgment is not a grade. Only public item content is sent into the runtime; grading keys remain host-owned. Portable downloads keep package validation, sandbox limits and explicit Use answer confirmation; this does not establish online compiler or publishing parity.

## UI design and behavior

Adapt the existing HoloSpace design and host controls. The active type picker, game IDE and prompt guide offer seven types. Vanilla JS HTML Module SDK is offered for each. Keep the current game layout, menus, responsive stage, confirmation, and progress UI. Text, matching and ordering starters use actual learner controls, not placeholder or prefilled answers. No new learner-visible source filenames. Retired records do not appear in normal study or authoring; full-library backup retains them.

## Implementation and verification steps

1. Separate active item schemas and historical storage contracts; remove retired evaluator, player, editor, labels, seed and ordinary export paths.
2. Filter inactive rows and modules without deleting them; preserve archived rows on active-set saves and validate draft/revision recovery.
3. Implement and reuse the seven-type response validator in both local sandboxes and trusted host; keep old game envelopes.
4. Extend portable package validation and answer confirmation while retaining isolation and protocol limits.
5. Update game starter templates, IDE type selection, AI prompt guide, and manuals.
6. Test all seven valid and invalid contracts, backward compatibility, retired type rejection and backup preservation. Run the TypeScript check and PWA production build; manually verify actual game interaction and authenticated offline reopening.
7. Release from main. If rollback is necessary, restore the previous deployment or revert this commit; no destructive migration is required.
