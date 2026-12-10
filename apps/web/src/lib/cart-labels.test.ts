import assert from 'node:assert/strict';
import test from 'node:test';
import { rosesLabel } from './cart-labels';

/**
 * A money band picks the stem count, so counts ending in 1 (21, 31, 71, 101) reach copy that
 * governs a case: the card label stays nominative, «букет из …» takes the genitive and
 * «Итого за …» / «Собрать …» take the accusative.
 */
test('rosesLabel keeps the bare count nominative', () => {
  assert.equal(rosesLabel(1), '1 роза');
  assert.equal(rosesLabel(2), '2 розы');
  assert.equal(rosesLabel(5), '5 роз');
  assert.equal(rosesLabel(11), '11 роз');
  assert.equal(rosesLabel(21), '21 роза');
  assert.equal(rosesLabel(71), '71 роза');
});

test('rosesLabel declines after из', () => {
  assert.equal(rosesLabel(21, 'genitive'), '21 розы');
  assert.equal(rosesLabel(71, 'genitive'), '71 розы');
  assert.equal(rosesLabel(2, 'genitive'), '2 роз');
  assert.equal(rosesLabel(5, 'genitive'), '5 роз');
  assert.equal(rosesLabel(11, 'genitive'), '11 роз');
});

test('rosesLabel declines after за and собрать', () => {
  assert.equal(rosesLabel(21, 'accusative'), '21 розу');
  assert.equal(rosesLabel(101, 'accusative'), '101 розу');
  assert.equal(rosesLabel(3, 'accusative'), '3 розы');
  assert.equal(rosesLabel(15, 'accusative'), '15 роз');
});
