import type { GameIntegrationType } from '../../types/study';
import { SESSION_CONFIG_TAG, SESSION_MANIFEST_TAG } from './sessionRunnableContract';
import { ADVENTURE_CONFIG_TAG, ADVENTURE_MANIFEST_TAG } from './adventureRunnableContract';
import { INDEPENDENT_CONFIG_TAG, INDEPENDENT_MANIFEST_TAG } from './independentRunnableContract';

export const STANDARD_MANIFEST_START_MARKER = '<!--STUDYVERSE_MANIFEST_START-->';
export const STANDARD_MANIFEST_END_MARKER = '<!--STUDYVERSE_MANIFEST_END-->';
export const STANDARD_CONFIG_START_MARKER = '<!--STUDYVERSE_CONFIG_START-->';
export const STANDARD_CONFIG_END_MARKER = '<!--STUDYVERSE_CONFIG_END-->';

const CATEGORY_LABELS: Record<GameIntegrationType, string> = {
  standard_study: 'Standard Study',
  study_session: 'Study Session',
  study_adventure: 'Study Adventure',
  independent: 'Independent',
};

const CATEGORY_ARTICLE_LABELS: Record<GameIntegrationType, string> = {
  standard_study: 'a Standard Study',
  study_session: 'a Study Session',
  study_adventure: 'a Study Adventure',
  independent: 'an Independent',
};

export function detectCrossCategoryRunnableMismatch(
  rawContent: string,
  expectedCategory: GameIntegrationType
): string | null {
  const trimmed = rawContent.trim();
  if (trimmed.startsWith('{')) {
    if (expectedCategory === 'standard_study') {
      return 'This file appears to be an editable IDE source JSON rather than a compiled runnable application (.studyverse-app.html). Use Download App to build a runnable package, or import source JSON inside the Game Module IDE.';
    }
    return `This file appears to be a JSON project file rather than a compiled ${CATEGORY_LABELS[expectedCategory]} runnable application (.studyverse-app.html). Missing ${CATEGORY_LABELS[expectedCategory]} metadata.`;
  }

  const detected: GameIntegrationType[] = [];
  if (
    rawContent.includes(STANDARD_MANIFEST_START_MARKER) ||
    rawContent.includes(STANDARD_CONFIG_START_MARKER)
  ) {
    detected.push('standard_study');
  }
  if (rawContent.includes(SESSION_MANIFEST_TAG) || rawContent.includes(SESSION_CONFIG_TAG)) {
    detected.push('study_session');
  }
  if (rawContent.includes(ADVENTURE_MANIFEST_TAG) || rawContent.includes(ADVENTURE_CONFIG_TAG)) {
    detected.push('study_adventure');
  }
  if (rawContent.includes(INDEPENDENT_MANIFEST_TAG) || rawContent.includes(INDEPENDENT_CONFIG_TAG)) {
    detected.push('independent');
  }

  const mismatched = detected.filter((cat) => cat !== expectedCategory);
  if (mismatched.length === 0) {
    return null;
  }

  if (detected.length > 1) {
    const names = detected.map((cat) => CATEGORY_LABELS[cat]).join(' and ');
    return `Runnable application contains mixed category metadata (${names}), which is not valid for ${CATEGORY_ARTICLE_LABELS[expectedCategory]} game.`;
  }

  const actual = mismatched[0];
  if (expectedCategory === 'standard_study') {
    return `This is ${CATEGORY_ARTICLE_LABELS[actual]} runnable application, not a Standard Study game.`;
  }
  return `This is ${CATEGORY_ARTICLE_LABELS[actual]} runnable application (contains ${CATEGORY_LABELS[actual]} metadata), not ${CATEGORY_ARTICLE_LABELS[expectedCategory]} game.`;
}
