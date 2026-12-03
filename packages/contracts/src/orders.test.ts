import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowedOrderTransitions,
  clampLineQuantity,
  isOrderTransitionAllowed,
  minLineQuantity,
  orderStatusLabel,
} from './orders';

test('roses (STEM) start at 3 stems; other kinds at 1', () => {
  assert.equal(minLineQuantity('STEM'), 3);
  assert.equal(minLineQuantity('BOUQUET'), 1);
  assert.equal(minLineQuantity(undefined), 1);
  assert.equal(clampLineQuantity('STEM', 1), 3);
  assert.equal(clampLineQuantity('STEM', 500), 101);
  assert.equal(clampLineQuantity('BOUQUET', 0), 1);
  assert.equal(clampLineQuantity('BOUQUET', 25), 20);
  assert.equal(clampLineQuantity('STEM', Number.NaN), 3);
});

test('delivery status path includes DELIVERING then COMPLETED', () => {
  assert.deepEqual(allowedOrderTransitions('RECEIVED', 'DELIVERY'), [
    'CONFIRMED',
    'CANCELLED',
  ]);
  assert.deepEqual(allowedOrderTransitions('READY', 'DELIVERY'), [
    'DELIVERING',
    'CANCELLED',
  ]);
  assert.equal(isOrderTransitionAllowed('DELIVERING', 'COMPLETED', 'DELIVERY'), true);
  assert.equal(isOrderTransitionAllowed('READY', 'COMPLETED', 'DELIVERY'), false);
});

test('pickup READY goes to COMPLETED without DELIVERING', () => {
  assert.deepEqual(allowedOrderTransitions('READY', 'PICKUP'), [
    'COMPLETED',
    'CANCELLED',
  ]);
  assert.equal(isOrderTransitionAllowed('READY', 'DELIVERING', 'PICKUP'), false);
});

test('terminal statuses have no transitions', () => {
  assert.deepEqual(allowedOrderTransitions('COMPLETED', 'DELIVERY'), []);
  assert.deepEqual(allowedOrderTransitions('CANCELLED', 'PICKUP'), []);
});

test('orderStatusLabel covers all statuses', () => {
  assert.equal(orderStatusLabel('RECEIVED'), 'Заказ получен');
  assert.equal(orderStatusLabel('CONFIRMED'), 'Заказ подтверждён');
  assert.equal(orderStatusLabel('PREPARING'), 'Собираем букет');
  assert.equal(orderStatusLabel('CANCELLED'), 'Отменён');
});
