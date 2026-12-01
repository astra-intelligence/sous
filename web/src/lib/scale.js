// Scaling a recipe's ingredients. The server parses each line into a
// quantity, an optional range top and a unit (spec.md §5); scaling multiplies
// those and rounds the result to something a cook would measure: the nearest
// eighth or third of a cup or spoon, a whole number of grams. Spoons and cups
// step up or down where that reads better: 6 tsp is 2 tbsp, ⅛ cup is 2 tbsp.
// Nothing is saved: the recipe stays as written, and only the reading is
// scaled.

// The multiples offered for a recipe with no servings to count by.
export const FACTORS = [0.5, 1, 1.5, 2, 3, 4];

const METRIC = new Set(['g', 'ml']);
const METRIC_BIG = new Set(['kg', 'l']);

// Fractions a cook can measure, as a part of one.
const PARTS = [0, 1 / 8, 1 / 4, 1 / 3, 3 / 8, 1 / 2, 5 / 8, 2 / 3, 3 / 4, 7 / 8, 1];

/** n rounded to the nearest measurable part: 1.27 → 1¼, 0.04 → ⅛ (never
 *  rounded away to nothing), 13.4 → 13. */
function measurable(n) {
  if (n >= 10) return Math.round(n);
  const whole = Math.floor(n);
  const frac = n - whole;
  const part = PARTS.reduce((a, b) => (Math.abs(b - frac) < Math.abs(a - frac) ? b : a));
  return whole + part || PARTS[1];
}

// Things counted whole (a carrot, a sprig, a can): a third of one isn't
// something a cook reaches for, so these go to halves, and whole numbers
// from three up.
const COUNTED = new Set([null, undefined, '', 'pinch', 'dash', 'clove', 'can', 'stick', 'sprig', 'bunch', 'slice', 'package', 'head']);
// Weights and the larger US volumes, read on a scale or a jug: quarters.
const QUARTERED = new Set(['lb', 'qt', 'pt', 'fl oz']);

const step = (n, by, least) => Math.max(least, Math.round(n / by) * by);

/** n rounded for its unit: grams and millilitres to a sensible step,
 *  kilograms and litres to two places, whole things to halves, pounds to
 *  quarters, ounces to halves, spoons and cups to a measurable part. */
export function round(n, unit) {
  if (COUNTED.has(unit)) return n >= 3 ? Math.round(n) : step(n, 0.5, 0.5);
  if (QUARTERED.has(unit)) return n >= 10 ? Math.round(n) : step(n, 0.25, 0.25);
  if (unit === 'oz') return n >= 10 ? Math.round(n) : step(n, 0.5, 0.5);
  if (METRIC.has(unit)) {
    if (n >= 100) return Math.round(n / 5) * 5;
    if (n >= 10) return Math.round(n);
    return Math.max(0.5, Math.round(n * 2) / 2);
  }
  if (METRIC_BIG.has(unit)) return Math.max(0.05, Math.round(n * 100) / 100);
  return measurable(n);
}

// Spoons and cups: each one's size in teaspoons, the least of it worth
// moving up to, and the parts of it a cook can measure (⅛ tsp is a spoon,
// ⅛ tbsp and ⅜ cup aren't).
const SPOONS = [
  { unit: 'tsp', size: 1, least: 0, parts: PARTS },
  { unit: 'tbsp', size: 3, least: 1, parts: [0, 1 / 2, 1] },
  { unit: 'cup', size: 48, least: 1 / 4, parts: [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1] },
];

/** Whether n lands on one of parts, within a hair, or is ten and over. */
function lands(n, parts) {
  if (n >= 10) return Math.abs(n - Math.round(n)) < 0.05;
  const frac = n - Math.floor(n);
  return parts.some((p) => Math.abs(p - frac) < 0.02);
}

/** A scaled spoon or cup amount in the unit it reads best in, rounded
 *  there. It moves up when the larger unit comes out measurable (6 tsp is
 *  2 tbsp, 12 tbsp is ¾ cup, but 5 tsp stays), and down when it's too small
 *  to measure where it is (⅛ cup is 2 tbsp, ½ tbsp is 1½ tsp). */
function spoon(q, max, unit) {
  let at = SPOONS.findIndex((s) => s.unit === unit);
  const lo = q * SPOONS[at].size;
  const hi = max == null ? null : max * SPOONS[at].size;
  const fits = (s) => lo / s.size >= s.least && lands(lo / s.size, s.parts) && (hi == null || lands(hi / s.size, s.parts));
  const up = SPOONS.slice(at + 1).reverse().find(fits);
  if (up) at = SPOONS.indexOf(up);
  else while (at > 0 && lo < SPOONS[at].size * SPOONS[at].least) at--;
  const s = SPOONS[at];
  return { q: round(lo / s.size, s.unit), max: hi == null ? null : round(hi / s.size, s.unit), unit: s.unit };
}

/** An ingredient row scaled by factor, its quantity and range rounded and
 *  its unit possibly changed. A row with no quantity, or a factor of one,
 *  comes back as it was. */
export function scaleRow(row, factor) {
  if (factor === 1 || row.quantity == null) return row;
  const q = row.quantity * factor;
  const max = row.quantity_max == null ? null : row.quantity_max * factor;
  const s = SPOONS.some((x) => x.unit === row.unit) ? spoon(q, max, row.unit) : { q: round(q, row.unit), max: max == null ? null : round(max, row.unit), unit: row.unit };
  return { ...row, quantity: s.q, quantity_max: s.max === s.q ? null : s.max, unit: s.unit, note: scaleNote(row.note, factor) };
}

// A note that opens with an amount in another measure ("170 g; cut into
// strips", "750 ml") is the same ingredient again, so it scales with it.
// Amounts further in are left alone: "2-inch (5 cm) chunks" is a size.
const NOTE_AMOUNT = /^(\d+(?:\.\d+)?)\s*(g|kg|ml|l|oz|lb)(?=$|[;,)\s])/i;

/** note with an opening amount scaled by factor. */
export function scaleNote(note, factor) {
  const m = note && NOTE_AMOUNT.exec(note);
  if (!m) return note;
  const unit = m[2].toLowerCase();
  const n = round(Number(m[1]) * factor, unit);
  return `${String(Math.round(n * 100) / 100)} ${m[2]}${note.slice(m[0].length)}`;
}

/** True for a row that has an amount Sous couldn't read: the parser left
 *  quantity empty but the line starts with a figure ("1 (14 oz) can…" read
 *  wrongly, or "2-3 x 400g tins"). Scaled, such a row is flagged, since it
 *  stays at the original amount. */
export function unscalable(row) {
  return row.quantity == null && /^\s*[\d¼½¾⅐-⅞]/.test(row.item || row.raw || '');
}

/** The steps a scale control moves through. By servings when the recipe has
 *  them: every whole serving from one up to twelve times the original (and
 *  at least to 24). Otherwise the fixed multiples in FACTORS. Each step is
 *  { factor, serves }, serves null when stepping by multiples. */
export function steps(servings) {
  if (!servings || servings <= 0) return FACTORS.map((factor) => ({ factor, serves: null }));
  const top = Math.max(24, servings * 12);
  const out = [];
  for (let n = 1; n <= top; n++) out.push({ factor: n / servings, serves: n });
  return out;
}

/** The step index for factor, or the one with a factor of one. */
export function stepAt(list, factor) {
  const i = list.findIndex((s) => Math.abs(s.factor - factor) < 1e-9);
  return i >= 0 ? i : list.findIndex((s) => Math.abs(s.factor - 1) < 1e-9);
}

/** A multiple as a cook says it: 2 → "×2", 0.5 → "×½", 1.5 → "×1½". */
export function times(factor) {
  const whole = Math.floor(factor);
  const frac = factor - whole;
  const f = { 0: '', 0.5: '½', 0.25: '¼', 0.75: '¾' }[frac] ?? '';
  return `×${whole || ''}${f || (whole ? '' : String(factor))}`;
}

// The scale for a recipe lasts as long as the browser tab, so reading the
// recipe and cooking it agree, and a fresh visit starts as written.
const key = (id) => `sous.scale.${id}`;

export function savedFactor(id) {
  try {
    const f = Number(sessionStorage.getItem(key(id)));
    return f > 0 ? f : 1;
  } catch {
    return 1;
  }
}

export function saveFactor(id, factor) {
  try {
    if (factor === 1) sessionStorage.removeItem(key(id));
    else sessionStorage.setItem(key(id), String(factor));
  } catch {
    // Private browsing without storage: the scale holds for this page only.
  }
}
