import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogCategoryTreeNodeDto } from '@bouquet-one/contracts';
import { categoryNavHref, findCategoryInTree } from './storefront-nav';

const tree: CatalogCategoryTreeNodeDto[] = [
  {
    id: '1',
    parentId: null,
    slug: 'bouquets',
    name: 'Букеты',
    listingKind: 'BOUQUETS',
    sortOrder: 10,
    visibility: 'VISIBLE',
    seoTitle: null,
    seoDescription: null,
    noIndex: false,
    children: [
      {
        id: '11',
        parentId: '1',
        slug: 'rose-bouquets',
        name: 'Букеты из роз',
        listingKind: 'BOUQUETS',
        sortOrder: 10,
        visibility: 'VISIBLE',
        seoTitle: null,
        seoDescription: null,
        noIndex: false,
        children: [],
      },
    ],
  },
];

test('categoryNavHref uses public catalog paths', () => {
  assert.equal(categoryNavHref('bouquets'), '/catalog/bouquets');
  assert.equal(categoryNavHref('roses'), '/catalog/roses');
});

test('findCategoryInTree returns node and ancestors', () => {
  const located = findCategoryInTree('rose-bouquets', tree);
  assert.ok(located);
  assert.equal(located.node.name, 'Букеты из роз');
  assert.equal(located.ancestors.length, 1);
  assert.equal(located.ancestors[0]?.slug, 'bouquets');
  assert.equal(findCategoryInTree('missing', tree), null);
});
