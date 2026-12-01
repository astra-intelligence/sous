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
  if (n <= 0) return 0; // the floors below keep a little from vanishing, not nothing from appearing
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

// --- units ------------------------------------------------------------------

// The systems a reader can choose: the recipe's own units, metric, or US.
export const SYSTEMS = ['written', 'metric', 'us'];

const ML = { tsp: 4.92892, tbsp: 14.7868, cup: 236.588, 'fl oz': 29.5735, pt: 473.176, qt: 946.353, ml: 1, l: 1000 };
const G = { oz: 28.3495, lb: 453.592, g: 1, kg: 1000 };
const US_UNITS = new Set(['tsp', 'tbsp', 'cup', 'fl oz', 'pt', 'qt', 'oz', 'lb']);
const METRIC_UNITS = new Set(['ml', 'l', 'g', 'kg']);

/** Whether a row in unit reads differently in system. */
const converts = (unit, system) => (system === 'metric' ? US_UNITS.has(unit) : system === 'us' ? METRIC_UNITS.has(unit) : false);

/** A volume in teaspoons, in the spoon or cup it reads best in: under a
 *  tablespoon in teaspoons, under a quarter cup in tablespoons, cups above,
 *  then rounded and moved as any spoon amount is. */
function bySpoon(tsp, maxTsp) {
  const s = SPOONS[tsp < 3 ? 0 : tsp < 12 ? 1 : 2];
  return spoon(tsp / s.size, maxTsp == null ? null : maxTsp / s.size, s.unit);
}

/** A metric amount in the larger unit from a thousand up. */
function metric(n, maxN, small, big) {
  // Rounded first, so 998 g, which reads as 1000 g, goes to 1 kg.
  const unit = round(n, small) >= 1000 ? big : small;
  const by = unit === big ? 1000 : 1;
  return { q: round(n / by, unit), max: maxN == null ? null : round(maxN / by, unit), unit };
}

/** q (and max) in unit, unrounded, as they read in system, rounded there.
 *  Metric keeps teaspoons and tablespoons, which metric kitchens measure
 *  with too; cups, pints and fluid ounces go to millilitres, ounces and
 *  pounds to grams. US goes to spoons and cups, ounces and pounds. */
function convert(q, max, unit, system) {
  if (system === 'metric') {
    if (unit in G) return metric(q * G[unit], max == null ? null : max * G[unit], 'g', 'kg');
    // Under a quarter cup, spoons; from there, a jug.
    if ((unit === 'tsp' || unit === 'tbsp') && q * ML[unit] < ML.cup / 4 - 0.5) return spoon(q, max, unit);
    return metric(q * ML[unit], max == null ? null : max * ML[unit], 'ml', 'l');
  }
  if (unit in G) {
    const oz = (q * G[unit]) / G.oz;
    const maxOz = max == null ? null : (max * G[unit]) / G.oz;
    // Under an ounce (yeast, salt, spices), half ounces are too coarse to
    // measure by (10 g would read as ½ oz, 14 g), so it stays in grams.
    if (oz < 1) return metric(q * G[unit], max == null ? null : max * G[unit], 'g', 'kg');
    if (round(oz, 'oz') >= 16) return { q: round(oz / 16, 'lb'), max: maxOz == null ? null : round(maxOz / 16, 'lb'), unit: 'lb' };
    return { q: round(oz, 'oz'), max: maxOz == null ? null : round(maxOz, 'oz'), unit: 'oz' };
  }
  return bySpoon((q * ML[unit]) / ML.tsp, max == null ? null : (max * ML[unit]) / ML.tsp);
}

/** An ingredient row scaled by factor and read in system ('written',
 *  'metric' or 'us'), its quantity and range rounded and its unit possibly
 *  changed. A row with no quantity, or one that neither scales nor
 *  converts, comes back as it was. When the note opens with the amount in
 *  the system wanted ("1 cup flour, 125 g"), the author's figure is used
 *  over a conversion, and leaves the note. */
export function scaleRow(row, factor, system = 'written') {
  if (partial(row)) return row;
  const to = row.quantity != null && converts(row.unit, system);
  if (row.quantity == null || (factor === 1 && !to)) return row;
  const q = row.quantity * factor;
  const max = row.quantity_max == null ? null : row.quantity_max * factor;
  let s;
  let note = scaleNote(row.note, factor);
  // A range from nothing ("0 to 2 cups") has no ratio to carry the note's
  // figure by, so it converts instead.
  const given = to && q > 0 ? noteAmount(row.note, system) : null;
  if (given) {
    // The note's amount is already in system; only its size is settled.
    const u = given.unit;
    const n = given.n * factor;
    const nMax = max == null ? null : n * (max / q);
    const base = G[u] ?? ML[u];
    s = system === 'us' ? convert(n, nMax, u, 'us') : metric(n * base, nMax == null ? null : nMax * base, u in G ? 'g' : 'ml', u in G ? 'kg' : 'l');
    note = given.rest;
  } else if (to) s = convert(q, max, row.unit, system);
  else if (SPOONS.some((x) => x.unit === row.unit)) s = spoon(q, max, row.unit);
  else s = { q: round(q, row.unit), max: max == null ? null : round(max, row.unit), unit: row.unit };
  return { ...row, quantity: s.q, quantity_max: s.max === s.q ? null : s.max, unit: s.unit, note };
}

const metricOrUS = (unit) => (METRIC_UNITS.has(unit) ? 'metric' : 'us');

/** The amount a note opens with, when it's in system: its figure, its unit
 *  and the rest of the note without it ("170 g; cut into strips" →
 *  170, 'g', 'cut into strips'). */
function noteAmount(note, system) {
  const m = note && NOTE_AMOUNT.exec(note);
  if (!m) return null;
  const unit = m[2].toLowerCase();
  if (metricOrUS(unit) !== system) return null;
  const rest = note.slice(m[0].length).replace(/^\s*[;,]\s*/, '').trim();
  return { n: Number(m[1]), unit, rest: rest || null };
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
 *  quantity empty but the line starts with a figure ("2-3 x 400g tins"), or
 *  the amount runs on into the item. Scaled or converted, such a row is
 *  flagged, since it stays at the original amount. */
export function unscalable(row) {
  return partial(row) || (row.quantity == null && /^\s*[\d¼½¾⅐-⅞]/.test(row.item || row.raw || ''));
}

const US_WORDS = /\b(cups?|c\.|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?|pints?|quarts?|qt|pt)\b/i;
const METRIC_WORDS = /\d\s*(g|kg|ml|l)\b|\b(grams?|kilograms?|millilit(?:re|er)s?|lit(?:re|er)s?)\b/i;

/** What to say beside a row Sous can't scale or convert: 'not scaled' when
 *  the recipe is scaled, 'not converted' when only the units changed and
 *  the line's own wording is in the other system ("2 cups stock, warm" is
 *  worth saying; "2-3 x 400g tins" read in metric isn't), otherwise null. */
export function flag(row, factor, system) {
  if (!unscalable(row)) return null;
  if (Math.abs(factor - 1) > 1e-9) return 'not scaled';
  const text = row.raw || row.item || '';
  if (system === 'metric' && US_WORDS.test(text)) return 'not converted';
  if (system === 'us' && METRIC_WORDS.test(text)) return 'not converted';
  return null;
}

/** True for a row whose amount runs on into its item: "1 cup plus 2
 *  tablespoons sugar" parses as 1 cup of "plus 2 tablespoons sugar", so
 *  scaling or converting the 1 cup alone would be wrong. It stays as
 *  written. */
const partial = (row) => row.quantity != null && /^\s*(plus|\+|and)\s+[\d¼½¾⅐-⅞]/i.test(row.item || '');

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

/** The units this device reads recipes in: a preference, kept. */
export function savedSystem() {
  try {
    const s = localStorage.getItem('sous.units');
    return SYSTEMS.includes(s) ? s : 'written';
  } catch {
    return 'written';
  }
}

export function saveSystem(system) {
  try {
    if (system === 'written') localStorage.removeItem('sous.units');
    else localStorage.setItem('sous.units', system);
  } catch {
    // No storage: the choice holds for this page only.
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
