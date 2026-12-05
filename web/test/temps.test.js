import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertTemps, toC, toF } from '../src/lib/temps.js';

const metric = (s) => convertTemps(s, 'metric');
const us = (s) => convertTemps(s, 'us');

test('oven heats round as dials read', () => {
  assert.deepEqual([325, 350, 375, 400, 425, 450].map(toC), [160, 180, 190, 200, 220, 230]);
  assert.deepEqual([160, 180, 190, 200, 220, 230].map(toF), [325, 350, 375, 400, 425, 450]);
});

test('precise heats keep their degree', () => {
  assert.equal(toF(63), 145); // a meat's safe heat
  assert.equal(toC(165), 74);
  assert.equal(toC(240), 115); // soft ball
});

test('a method’s temperatures convert in place', () => {
  assert.equal(metric('Preheat the oven to 350°F. Bake 30 minutes.'), 'Preheat the oven to 180°C. Bake 30 minutes.');
  assert.equal(metric('Heat to 375 degrees F, then fry.'), 'Heat to 190°C, then fry.');
  assert.equal(metric('Roast at 425 °F'), 'Roast at 220°C');
  assert.equal(metric('Set it to 400F.'), 'Set it to 200°C.');
  assert.equal(us('Bake at 180°C (fan 160°C).'), 'Bake at 350°F (fan 325°F).');
  assert.equal(us('Cook to 63 degrees Celsius.'), 'Cook to 145°F.');
});

test('ranges convert at both ends', () => {
  assert.equal(metric('Bake at 325-350°F.'), 'Bake at 160–180°C.');
});

test('a temperature given both ways keeps the author’s figure', () => {
  assert.equal(metric('Preheat to 400°F (200°C).'), 'Preheat to 200°C.');
  assert.equal(us('Preheat to 400°F (200°C).'), 'Preheat to 400°F.');
  assert.equal(metric('Heat the oven to 220°C/425°F.'), 'Heat the oven to 220°C.');
  assert.equal(us('Heat the oven to 220°C / 425°F, then roast.'), 'Heat the oven to 425°F, then roast.');
});

test('as written, and text without temperatures, are left alone', () => {
  assert.equal(convertTemps('Preheat to 350°F.', 'written'), 'Preheat to 350°F.');
  assert.equal(metric('Add 2 C flour and 3 eggs.'), 'Add 2 C flour and 3 eggs.');
  assert.equal(metric('Cut into 2-inch pieces; bake 350 minutes? no.'), 'Cut into 2-inch pieces; bake 350 minutes? no.');
  assert.equal(metric('Already 180°C.'), 'Already 180°C.');
});

test('a range given both ways keeps the author’s range', () => {
  assert.equal(metric('until it reads 125 to 130°F (52 to 54°C) for medium-rare'), 'until it reads 52–54°C for medium-rare');
  assert.equal(us('until it reads 125 to 130°F (52 to 54°C) for medium-rare'), 'until it reads 125–130°F for medium-rare');
});
