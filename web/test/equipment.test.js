import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equipName, timingSummary, lanes } from '../src/lib/meals.js';

test('equipment is named as a cook would', () => {
  assert.equal(equipName('vessel:pie plate'), 'pie plate');
  assert.equal(equipName('appliance:stand mixer'), 'stand mixer');
  assert.equal(equipName('counter'), 'counter space');
  assert.equal(equipName('stovetop'), 'stovetop');
  assert.equal(equipName(null), '');
});

test('two baking sheets are two of them, not two racks', () => {
  assert.equal(timingSummary({ minutes: 30, equipment: 'vessel:baking sheet', space: 2 }), '30 min · baking sheet · 2 of them');
  assert.equal(timingSummary({ minutes: 30, equipment: 'oven', space: 2 }), '30 min · oven · 2 racks');
});

test('a pan’s lane is named by the pan', () => {
  const t = (equipment) => ({ key: equipment, kind: 'step', minutes: 30, start: '2026-12-03T18:00:00Z', end: '2026-12-03T18:30:00Z', equipment });
  const out = lanes({ serve_at: '2026-12-03T20:00:00Z', tasks: [t('vessel:pie plate')] }, 'UTC', [], 0);
  assert.deepEqual(out.lanes.map((l) => l.name), ['Pie plate']);
});
