// Temperatures in a recipe's own words ("Preheat the oven to 350°F", "fry
// at 180 degrees C", "325-350°F", "400°F (200°C)"), read in metric or US
// units. The text is left alone except for the temperatures, and 'written'
// leaves it alone entirely.

// A figure, an optional range top, a degree mark or word, and the scale:
// "350°F", "350 °F", "350 degrees F", "180 degrees Celsius", "325–350°F".
const MARKED = String.raw`(\d{2,3})(?:\s*(?:–|—|-|to)\s*(\d{2,3}))?(?:\s?[°º˚]\s?|\s+degrees?\s+|\s?deg\.?\s?)(F|C|Fahrenheit|Celsius|centigrade)\b`;
// Without a mark, only three figures with a capital F or C: "350F", "180 C".
// Fewer figures with a bare C is too often cups ("2 C flour").
const BARE = String.raw`(\d{3})(?:\s*(?:–|—|-|to)\s*(\d{3}))?\s?([FC])\b`;
const TEMP = new RegExp(`${MARKED}|${BARE}`, 'gi');

const scaleOf = (word) => (/^f/i.test(word) ? 'F' : 'C');

/** A °F temperature in °C, rounded as it would be read: oven heats (150°C
 *  and up) to the nearest ten, as dials are marked (350°F is 180°C);
 *  sugar and frying heats to five; anything under boiling, a meat or a
 *  water bath, to the degree. */
export function toC(f) {
  const c = ((f - 32) * 5) / 9;
  if (c >= 150) return Math.round(c / 10) * 10;
  if (c >= 100) return Math.round(c / 5) * 5;
  return Math.round(c);
}

/** A °C temperature in °F: oven heats (300°F and up) to the nearest 25, as
 *  US dials are marked (180°C is 350°F); between boiling and that to five;
 *  under boiling to the degree. */
export function toF(c) {
  const f = (c * 9) / 5 + 32;
  if (f >= 300) return Math.round(f / 25) * 25;
  if (f >= 212) return Math.round(f / 5) * 5;
  return Math.round(f);
}

function read(m) {
  const lo = Number(m[1] ?? m[4]);
  const top = m[2] ?? m[5];
  const raw = m[3] ?? m[6];
  // A bare letter must be a capital: "350f" is too likely something else.
  if (m[6] && raw !== raw.toUpperCase()) return null;
  return { lo, hi: top == null ? null : Number(top), scale: scaleOf(raw), start: m.index, end: m.index + m[0].length };
}

const write = (lo, hi, scale) => `${hi == null ? lo : `${lo}–${hi}`}°${scale}`;

/** t in scale ('C' or 'F'), converted and rounded when it isn't already. */
function inScale(t, scale) {
  if (t.scale === scale) return write(t.lo, t.hi, scale);
  const to = scale === 'C' ? toC : toF;
  return write(to(t.lo), t.hi == null ? null : to(t.hi), scale);
}

/** text with its temperatures in system: 'metric' (°C) or 'us' (°F).
 *  A temperature already given both ways ("400°F (200°C)", "200°C/400°F")
 *  keeps the author's own figure for the system and drops the other. */
export function convertTemps(text, system) {
  if (!text || (system !== 'metric' && system !== 'us')) return text;
  const scale = system === 'metric' ? 'C' : 'F';
  const found = [...text.matchAll(TEMP)].map(read).filter(Boolean);
  if (!found.length) return text;
  let out = '';
  let at = 0;
  for (let i = 0; i < found.length; i++) {
    const t = found[i];
    const next = found[i + 1];
    out += text.slice(at, t.start);
    at = t.end;
    // Given both ways: "400°F (200°C)" or "200°C / 400°F".
    if (next && next.scale !== t.scale) {
      const gap = text.slice(t.end, next.start);
      const close = /^\s*\)/.exec(text.slice(next.end));
      const paren = /^\s*\(\s*$/.test(gap) && close;
      if (paren || /^\s*\/\s*$/.test(gap)) {
        out += write(...(t.scale === scale ? [t.lo, t.hi] : [next.lo, next.hi]), scale);
        at = next.end + (paren ? close[0].length : 0);
        i++;
        continue;
      }
    }
    out += inScale(t, scale);
  }
  return out + text.slice(at);
}
