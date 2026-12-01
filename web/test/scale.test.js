import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scaleRow, round, unscalable, flag, steps, stepAt, times } from '../src/lib/scale.js';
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

const inUnits = (q, unit, system, f = 1, extra = {}) => scaleRow({ ...row(q, unit), ...extra }, f, system);
const reads = (...a) => amount(inUnits(...a));

test('metric: weights to grams, cups and pints to millilitres, spoons stay', () => {
  assert.equal(reads(8, 'oz', 'metric'), '225 g');
  assert.equal(reads(3.5, 'lb', 'metric'), '1.59 kg');
  assert.equal(reads(1, 'cup', 'metric'), '235 ml');
  assert.equal(reads(2, 'qt', 'metric'), '1.89 l');
  assert.equal(reads(2, 'tbsp', 'metric'), '2 tbsp');
  assert.equal(reads(1, 'cup', 'metric', 2), '475 ml'); // scaled, then converted, rounded once
});

test('US: grams to ounces and pounds, millilitres to spoons and cups', () => {
  assert.equal(reads(225, 'g', 'us'), '8 oz');
  assert.equal(reads(1, 'kg', 'us'), '2¼ lb');
  assert.equal(reads(250, 'ml', 'us'), '1 cup');
  assert.equal(reads(15, 'ml', 'us'), '1 tbsp');
  assert.equal(reads(5, 'ml', 'us'), '1 tsp');
  assert.equal(reads(2, 'l', 'us'), '8½ cups');
});

test('units already in the system, and things counted, are left alone', () => {
  const r = row(200, 'g');
  assert.equal(scaleRow(r, 1, 'metric'), r);
  const egg = row(2, null);
  assert.equal(scaleRow(egg, 1, 'us'), egg);
  assert.equal(reads(2, 'cup', 'written'), '2 cups');
});

test('a note’s amount in the system wanted is used over a conversion', () => {
  const flour = inUnits(1, 'cup', 'metric', 1, { note: '125 g; sifted' });
  assert.equal(amount(flour), '125 g');
  assert.equal(flour.note, 'sifted');
  const bacon = inUnits(170, 'g', 'us', 2, { note: '6 oz' });
  assert.equal(amount(bacon), '12 oz');
  assert.equal(bacon.note, null);
  // A note in the recipe's own system stays, scaled.
  assert.equal(inUnits(6, 'oz', 'us', 2, { note: '170 g' }).note, '340 g');
});

test('ranges convert at both ends', () => {
  assert.equal(reads(1, 'lb', 'metric', 1, { quantity_max: 2 }), '455–905 g');
});

test('metric keeps spoons under a quarter cup, and goes to millilitres above', () => {
  assert.equal(reads(3, 'tbsp', 'metric'), '3 tbsp');
  assert.equal(reads(8, 'tbsp', 'metric'), '120 ml');
});

test('an amount that runs on into its item is left as written, and flagged', () => {
  const sugar = { raw: '', quantity: 1, quantity_max: null, unit: 'cup', item: 'plus 2 tablespoons superfine sugar', note: '225 g' };
  assert.equal(scaleRow(sugar, 2), sugar);
  assert.equal(scaleRow(sugar, 1, 'metric'), sugar);
  assert.equal(unscalable(sugar), true);
});

test('US: weights under an ounce stay in grams', () => {
  assert.equal(reads(2, 'g', 'us'), '2 g');
  assert.equal(reads(10, 'g', 'us'), '10 g');
  assert.equal(reads(30, 'g', 'us'), '1 oz');
});

test('the larger unit is chosen after rounding, not before', () => {
  assert.equal(reads(2.2, 'lb', 'metric'), '1 kg'); // 998 g reads as 1000 g
  assert.equal(reads(450, 'g', 'us'), '1 lb'); // 15.9 oz reads as 16 oz
});

test('ounces are weight; fluid ounces are volume', () => {
  assert.equal(reads(8, 'oz', 'metric'), '225 g');
  assert.equal(reads(8, 'fl oz', 'metric'), '235 ml');
});

test('a range from nothing converts rather than using the note', () => {
  assert.equal(reads(0, 'cup', 'metric', 1, { quantity_max: 1, note: '125 g' }), '0–235 ml');
});

test('only a line worded in the other system is flagged as not converted', () => {
  const tins = { raw: '2-3 x 400g tins tomatoes', item: '2-3 x 400g tins tomatoes', quantity: null };
  assert.equal(flag(tins, 1, 'metric'), null);
  assert.equal(flag(tins, 1, 'us'), 'not converted');
  assert.equal(flag(tins, 2, 'metric'), 'not scaled');
  assert.equal(flag(tins, 1, 'written'), null);
  assert.equal(flag({ raw: '2 eggs', item: 'eggs', quantity: 2 }, 2, 'metric'), null);
});
