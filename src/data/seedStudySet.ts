import type { CanonicalStudyItem, StudyItemType } from '../types/study';

export const CANONICAL_SEED_FIXTURE: { items: CanonicalStudyItem[] } = {
  items: [
    {
      item_type: 'flashcard',
      content: {
        front: 'What is the capital of Japan?',
        back: 'Tokyo',
        hint: 'It begins with T.',
      },
      answer_key: {
        grading_policy: 'completion',
      },
    },
    {
      item_type: 'multiple_choice',
      content: {
        question: 'What is 5 + 3?',
        options: [
          { id: 'a', text: '6' },
          { id: 'b', text: '8' },
          { id: 'c', text: '10' },
        ],
      },
      answer_key: {
        grading_policy: 'auto',
        evaluator: {
          strategy: 'single_choice',
          correct_choice_id: 'b',
        },
        explanation: {
          general: '5 + 3 = 8.',
        },
      },
    },
    {
      item_type: 'multiple_select',
      content: {
        question: 'Select all prime numbers.',
        options: [
          { id: 'a', text: '2' },
          { id: 'b', text: '4' },
          { id: 'c', text: '5' },
          { id: 'd', text: '9' },
        ],
      },
      answer_key: {
        grading_policy: 'auto',
        evaluator: {
          strategy: 'multiple_select',
          correct_choice_ids: ['a', 'c'],
        },
        partial_credit_rules: {
          mode: 'proportional',
        },
      },
    },
    {
      item_type: 'fill_blank',
      content: {
        prompt: 'Plants absorb {{blank}} from the atmosphere.',
        blanks: [
          {
            id: 'blank_1',
            placeholder: 'Answer',
          },
        ],
      },
      answer_key: {
        grading_policy: 'auto',
        evaluator: {
          strategy: 'exact_text',
          expected: 'carbon dioxide',
        },
        accepted_answers: ['CO2', 'CO₂'],
      },
    },
    {
      item_type: 'matching',
      content: {
        left: [
          { id: 'heart', label: 'Heart' },
          { id: 'lungs', label: 'Lungs' },
        ],
        right: [
          { id: 'pump', label: 'Pumps blood' },
          { id: 'breathe', label: 'Exchanges oxygen and carbon dioxide' },
        ],
      },
      answer_key: {
        grading_policy: 'auto',
        evaluator: {
          strategy: 'matching_pairs',
          correct_pairs: [
            { left: 'heart', right: 'pump' },
            { left: 'lungs', right: 'breathe' },
          ],
        },
      },
    },
    {
      item_type: 'ordering',
      content: {
        prompt: 'Order these planets from nearest to farthest from the Sun.',
        choices: [
          { id: 'earth', label: 'Earth' },
          { id: 'mercury', label: 'Mercury' },
          { id: 'venus', label: 'Venus' },
        ],
      },
      answer_key: {
        grading_policy: 'auto',
        evaluator: {
          strategy: 'sequence_order',
          correct_order: ['mercury', 'venus', 'earth'],
        },
      },
    },
    {
      item_type: 'short_answer',
      content: { question: 'What is the capital of the Philippines?', placeholder: 'Enter your answer' },
      answer_key: { grading_policy: 'auto', evaluator: { strategy: 'exact_text', expected: 'Manila' }, accepted_answers: ['City of Manila'] },
    },
  ],
};

export const SEED_STUDY_SET_META = {
  id: 'seed-foundations-essentials',
  title: 'Foundations Sampler: Science, Math & Geography',
  description:
    'Ready-to-study starter set with all seven Study Item formats.',
  subject: 'General Knowledge',
  tags: ['starter', 'science', 'math'],
};

export function createDefaultItem(itemType: StudyItemType): CanonicalStudyItem {
  switch (itemType) {
    case 'flashcard':
      return {
        item_type: 'flashcard',
        content: {
          front: '',
          back: '',
          hint: '',
        },
        answer_key: {
          grading_policy: 'completion',
        },
      };
    case 'multiple_choice':
      return {
        item_type: 'multiple_choice',
        content: {
          question: '',
          options: [
            { id: 'a', text: '' },
            { id: 'b', text: '' },
            { id: 'c', text: '' },
          ],
        },
        answer_key: {
          grading_policy: 'auto',
          evaluator: {
            strategy: 'single_choice',
            correct_choice_id: 'a',
          },
          explanation: {
            general: '',
          },
        },
      };
    case 'multiple_select':
      return {
        item_type: 'multiple_select',
        content: {
          question: '',
          options: [
            { id: 'a', text: '' },
            { id: 'b', text: '' },
            { id: 'c', text: '' },
            { id: 'd', text: '' },
          ],
        },
        answer_key: {
          grading_policy: 'auto',
          evaluator: {
            strategy: 'multiple_select',
            correct_choice_ids: ['a'],
          },
          partial_credit_rules: {
            mode: 'proportional',
          },
          explanation: {
            general: '',
          },
        },
      };
    case 'short_answer':
      return { item_type:'short_answer',content:{question:'',placeholder:'Enter your answer'},
        answer_key:{grading_policy:'auto',evaluator:{strategy:'exact_text',expected:''},accepted_answers:[]} };
    case 'fill_blank':
      return {
        item_type: 'fill_blank',
        content: {
          prompt: 'Enter a sentence with {{blank}} here.',
          blanks: [{ id: 'blank_1', placeholder: 'Answer' }],
        },
        answer_key: {
          grading_policy: 'auto',
          evaluator: {
            strategy: 'exact_text',
            expected: '',
            case_sensitive: false,
            normalize_unicode: true,
            trim_whitespace: true,
          },
          accepted_answers: [],
          explanation: {
            general: '',
          },
        },
      };
    case 'matching':
      return {
        item_type: 'matching',
        content: {
          left: [
            { id: 'left_1', label: '' },
            { id: 'left_2', label: '' },
          ],
          right: [
            { id: 'right_1', label: '' },
            { id: 'right_2', label: '' },
          ],
        },
        answer_key: {
          grading_policy: 'auto',
          evaluator: {
            strategy: 'matching_pairs',
            correct_pairs: [
              { left: 'left_1', right: 'right_1' },
              { left: 'left_2', right: 'right_2' },
            ],
          },
          explanation: {
            general: '',
          },
        },
      };
    case 'ordering':
      return {
        item_type: 'ordering',
        content: {
          prompt: '',
          choices: [
            { id: 'step_1', label: '' },
            { id: 'step_2', label: '' },
            { id: 'step_3', label: '' },
          ],
        },
        answer_key: {
          grading_policy: 'auto',
          evaluator: {
            strategy: 'sequence_order',
            correct_order: ['step_1', 'step_2', 'step_3'],
          },
          explanation: {
            general: '',
          },
        },
      };
  }
}

export const ITEM_TYPE_CATALOG: Array<{
  type: StudyItemType;
  label: string;
  shortLabel: string;
  description: string;
  gradingSummary: string;
}> = [
  {
    type: 'flashcard',
    label: 'Flashcard',
    shortLabel: 'Flashcard',
    description: 'Two-sided memory card with optional hint and self-paced completion.',
    gradingSummary: 'Completion',
  },
  {
    type: 'multiple_choice',
    label: 'Multiple Choice',
    shortLabel: 'Multi Choice',
    description: 'Single-answer radio selection with instant feedback and explanation.',
    gradingSummary: 'Single choice',
  },
  {
    type: 'multiple_select',
    label: 'Multiple Select',
    shortLabel: 'Multi Select',
    description: 'Checkboxes supporting multiple correct options and proportional credit.',
    gradingSummary: 'Proportional credit',
  },
  {
    type: 'fill_blank',
    label: 'Fill in the Blank',
    shortLabel: 'Fill Blank',
    description: 'Inline {{blank}} prompt with Unicode normalization and accepted alternatives.',
    gradingSummary: 'Exact text + aliases',
  },
  {
    type: 'short_answer', label: 'Question and Answer', shortLabel: 'Q&A',
    description: 'Answer a question with a word, phrase or number written as text.',
    gradingSummary: 'Exact text + aliases',
  },
  {
    type: 'matching',
    label: 'Matching',
    shortLabel: 'Matching',
    description: 'Connect corresponding prompts and answers with click, touch, or keyboard.',
    gradingSummary: 'Pairwise credit',
  },
  {
    type: 'ordering',
    label: 'Ordering',
    shortLabel: 'Ordering',
    description: 'Arrange steps or items into the exact sequence using drag or arrow buttons.',
    gradingSummary: 'Sequence order',
  },
];
