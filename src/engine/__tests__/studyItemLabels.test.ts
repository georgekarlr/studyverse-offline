import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultItem } from '../../data/seedStudySet';
import { ACTIVE_STUDY_ITEM_TYPES } from '../../types/study';
import { getItemSummaryText, getItemTypeLabel } from '../studyItemLabels';

test('Study item summaries support images for every active item type', () => {
  for (const type of ACTIVE_STUDY_ITEM_TYPES) {
    const item = createDefaultItem(type);
    const { content } = item;
    if ('prompt' in content) content.prompt = '';
    content.image_asset_id = 'illustration';
    assert.equal(getItemSummaryText(item), getItemTypeLabel(type) + ' · Image');
    content.image_alt = 'Map of the Philippines';
    assert.equal(getItemSummaryText(item), 'Map of the Philippines');
  }
});

test('Summaries prefer question text over image descriptions and preserve matching labels', () => {
  const item = createDefaultItem('multiple_choice');
  assert.equal(item.item_type, 'multiple_choice');
  item.content.question = 'Which island is shown?';
  item.content.image_asset_id = 'illustration';
  item.content.image_alt = 'Island map';
  assert.equal(getItemSummaryText(item), 'Which island is shown?');

  const matching = createDefaultItem('matching');
  assert.equal(matching.item_type, 'matching');
  matching.content.left = [{ id: '1', label: 'Heart' }, { id: '2', label: 'Lungs' }];
  assert.equal(getItemSummaryText(matching), 'Match 2 pairs (Heart…)');
});
