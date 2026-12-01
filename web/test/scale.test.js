import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaleRow, round, unscalable, steps, stepAt, times } from '../src/lib/scale.js';
import { amount } from '../src/lib/format.js';

const row = (quantity, unit, quantity_max = null) => ({ raw: '', item: 'x', quantity, quantity_max, unit });
const scaled = (q, unit, f, max) => amount(scaleRow(row(q, unit, max), f));

test('a factor of one leaves the row as written', () => {
  const r = row(1 / 3, 'cup');
  assert.equal(scaleRow(r, 1), r);
});

test('counts and spoons round to a part a cook can measure', () => {
  assert.equal(scaled(1, null, 1.5), '1½');
  assert.equal(scaled(3, null, 0.5), '1½');
  assert.equal(scaled(2 / 3, 'cup', 2), '1⅓ cups');
  assert.equal(scaled(1, 'cup', 1.25), '1¼ cups');
  assert.equal(scaled(1, 'tsp', 1 / 6), '⅛ tsp'); // never rounded away to nothing
  assert.equal(scaled(7, null, 2), '14');
});

test('ranges scale at both ends', () => {
  assert.equal(scaled(2, null, 2, 3), '4–6');
});

test('spoons and cups move to the unit that reads best', () => {
  assert.equal(scaled(1, 'tbsp', 4), '¼ cup');
  assert.equal(scaled(2, 'tsp', 3), '2 tbsp');
  assert.equal(scaled(1, 'tsp', 5), '5 tsp'); // 1⅔ tbsp isn't a measure
  assert.equal(scaled(1 / 4, 'cup', 0.5), '2 tbsp');
  assert.equal(scaled(1, 'tbsp', 0.5), '1½ tsp');
  assert.equal(scaled(3 / 4, 'cup', 2), '1½ cups');
  assert.equal(scaled(3, 'tbsp', 2), '6 tbsp'); // ⅜ cup isn't a measure
});

test('metric rounds to a sensible step', () => {
  assert.equal(round(337.5, 'g'), 340);
  assert.equal(round(12.4, 'ml'), 12);
  assert.equal(round(2.2, 'g'), 2);
  assert.equal(round(1.125, 'kg'), 1.13);
});

test('a line with a figure the parser missed is flagged', () => {
  assert.equal(unscalable({ quantity: null, item: '2-3 x 400g tins tomatoes' }), true);
  assert.equal(unscalable({ quantity: null, item: 'salt, to taste' }), false);
  assert.equal(unscalable({ quantity: 2, item: 'eggs' }), false);
});

test('steps go by servings when there are some, by multiples when not', () => {
  const by4 = steps(4);
  assert.equal(by4[stepAt(by4, 1)].serves, 4);
  assert.equal(by4[0].serves, 1);
  assert.equal(by4.at(-1).serves, 48);
  const plain = steps(null);
  assert.deepEqual(plain.map((s) => s.factor), [0.5, 1, 1.5, 2, 3, 4]);
  assert.equal(stepAt(plain, 7), 1); // an unknown factor falls back to as written
});

test('multiples read as a cook says them', () => {
  assert.equal(times(2), '×2');
  assert.equal(times(0.5), '×½');
  assert.equal(times(1.5), '×1½');
});

test('whole things go to halves, and whole numbers from three', () => {
  assert.equal(scaled(1, null, 4 / 3), '1½');
  assert.equal(scaled(4, 'sprig', 4 / 3), '5 sprigs');
  assert.equal(scaled(1, null, 0.25), '½'); // never none
});

test('pounds go to quarters, ounces to halves', () => {
  assert.equal(scaled(3.5, 'lb', 4 / 3), '4¾ lb');
  assert.equal(scaled(6, 'oz', 4 / 3), '8 oz');
  assert.equal(scaled(3, 'oz', 1.25), '4 oz');
});

test('a note’s opening amount scales with the line', () => {
  assert.equal(scaleRow({ ...row(6, 'oz'), note: '170 g; cut into 1/4-inch strips' }, 2).note, '340 g; cut into 1/4-inch strips');
  assert.equal(scaleRow({ ...row(1, null), note: '750 ml' }, 2).note, '1500 ml');
  assert.equal(scaleRow({ ...row(2, 'lb'), note: 'cut into 2-inch (5 cm) chunks' }, 2).note, 'cut into 2-inch (5 cm) chunks');
});
