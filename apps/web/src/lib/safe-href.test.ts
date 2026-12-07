import assert from 'node:assert/strict';
import test from 'node:test';
import { safeOptionalStorefrontHref, safeStorefrontHref } from './safe-href';

test('safeStorefrontHref falls back for unsafe or empty hrefs', () => {
  assert.equal(safeStorefrontHref('/catalog/roses'), '/catalog/roses');
  assert.equal(safeStorefrontHref('https://t.me/buket_n1'), 'https://t.me/buket_n1');
  assert.equal(safeStorefrontHref('javascript:alert(1)'), '/catalog/bouquets');
  assert.equal(safeStorefrontHref('//evil.example'), '/catalog/bouquets');
  assert.equal(safeStorefrontHref(null), '/catalog/bouquets');
});

test('safeOptionalStorefrontHref hides unsafe CMS contact links', () => {
  assert.equal(safeOptionalStorefrontHref('https://t.me/buket_n1'), 'https://t.me/buket_n1');
  assert.equal(safeOptionalStorefrontHref(' https://wa.me/375291234567 '), 'https://wa.me/375291234567');
  assert.equal(safeOptionalStorefrontHref('javascript:alert(document.cookie)'), null);
  assert.equal(safeOptionalStorefrontHref('data:text/html,<script>1</script>'), null);
  assert.equal(safeOptionalStorefrontHref('//evil.example/tg'), null);
  assert.equal(safeOptionalStorefrontHref(''), null);
  assert.equal(safeOptionalStorefrontHref('   '), null);
  assert.equal(safeOptionalStorefrontHref(null), null);
  assert.equal(safeOptionalStorefrontHref(undefined), null);
});
