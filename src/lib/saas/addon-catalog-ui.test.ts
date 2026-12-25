import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADDON_CATEGORY_TABS,
  ADDON_UI_META,
  chunkItemsIntoSlides,
  filterAddOnsByCategory,
} from './addon-catalog-ui';
import { ADDON_DEFINITIONS } from './hybrid-pricing';

test('filterAddOnsByCategory returns all add-ons with complete UI metadata for ALL', () => {
  const all = filterAddOnsByCategory('ALL');
  assert.equal(all.length, ADDON_DEFINITIONS.length);
  assert.equal(all.length, 14);

  for (const item of all) {
    assert.ok(item.meta, `Missing UI metadata for ${item.code}`);
    assert.ok(item.meta.benefitHeadline.length > 5);
    assert.ok(item.meta.suitableFor.length > 5);
    assert.equal(item.meta, ADDON_UI_META[item.code]);
  }
});

test('filterAddOnsByCategory partitions add-ons cleanly across non-ALL category tabs', () => {
  const categoryIds = ADDON_CATEGORY_TABS.map((t) => t.id).filter((id) => id !== 'ALL');
  const seenCodes = new Set<string>();

  for (const cat of categoryIds) {
    const items = filterAddOnsByCategory(cat);
    assert.ok(items.length >= 3, `Expected at least 3 add-ons in category ${cat}`);
    for (const item of items) {
      assert.equal(item.meta.category, cat);
      assert.equal(seenCodes.has(item.code), false, `Duplicate code ${item.code}`);
      seenCodes.add(item.code);
    }
  }

  assert.equal(seenCodes.size, ADDON_DEFINITIONS.length);
});

test('filterAddOnsByCategory respects excludeCodes filter', () => {
  const filtered = filterAddOnsByCategory('ALL', {
    excludeCodes: ['ADDON_EXTRA_STAFF', 'ADDON_EXTRA_BRANCH'],
  });
  assert.equal(filtered.length, ADDON_DEFINITIONS.length - 2);
  assert.equal(filtered.some((i) => i.code === 'ADDON_EXTRA_STAFF'), false);
  assert.equal(filtered.some((i) => i.code === 'ADDON_EXTRA_BRANCH'), false);
});

test('chunkItemsIntoSlides splits arrays evenly and handles edge sizes safely', () => {
  const items = [1, 2, 3, 4, 5, 6, 7];
  assert.deepEqual(chunkItemsIntoSlides(items, 3), [[1, 2, 3], [4, 5, 6], [7]]);
  assert.deepEqual(chunkItemsIntoSlides(items, 2), [[1, 2], [3, 4], [5, 6], [7]]);
  assert.deepEqual(chunkItemsIntoSlides([], 3), []);
  assert.deepEqual(chunkItemsIntoSlides([1, 2], 0), [[1], [2]]);
  assert.deepEqual(chunkItemsIntoSlides([1, 2], -5), [[1], [2]]);
});
