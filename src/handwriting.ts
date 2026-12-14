import type {Point} from 'sn-plugin-lib';

// A single-line font, so that text can be written as pen strokes. A letter is a list of
// strokes of "x,y" points, where y 0 is the top of a digit and 10 the line it stands on.
// "~" marks a curve: its corners get rounded.
const GLYPHS: Record<string, string> = {
  '0': '~3,0 0,0 0,10 6,10 6,0 3,0',
  '1': '1,2 3,0 3,10',
  '2': '~0,2 0,0 6,0 6,4 3,7 0,10|0,10 6,10',
  '3': '~0,1 1,0 6,0 6,5 2,5|~2,5 6,5 6,10 1,10 0,9',
  '4': '4,10 4,0 0,7 6,7',
  '5': '6,0 1,0 0,5|~0,5 1,4 6,4 6,10 1,10 0,9',
  '6': '~5,0 2,1 0,5 0,10 6,10 6,5 1,5 0,7',
  '7': '0,0 6,0 2,10',
  '8': '~3,5 0,5 0,0 6,0 6,5 3,5 0,5 0,10 6,10 6,5 3,5',
  '9': '~6,3 5,5 0,5 0,0 6,0 6,5 4,9 1,10',
  a: '~5,4 0,4 0,10 5,10 5,6|5,4 5,10',
  b: '0,0 0,10|~0,6 0,4 5,4 5,10 0,10 0,8',
  c: '~5,5 4,4 0,4 0,10 4,10 5,9',
  d: '5,0 5,10|~5,6 5,4 0,4 0,10 5,10 5,8',
  e: '0,7 5,7|~5,7 5,4 0,4 0,10 4,10 5,9',
  f: '~5,1 4,0 2,0 2,3 2,10|0,4 4,4',
  g: '~5,6 5,4 0,4 0,10 5,10 5,8|~5,4 5,11 5,13 1,13 0,12',
  h: '0,0 0,10|~0,6 1,4 5,4 5,7 5,10',
  i: '1,4 1,10|1,1 1,1.6',
  j: '~3,4 3,11 3,13 1,13 0,12|3,1 3,1.6',
  k: '0,0 0,10|4,4 0,8|1.5,6.5 5,10',
  // With a hook, so that it does not look like a 1.
  l: '~1,0 1,6 1,10 4,10 4.5,9',
  m: '0,4 0,10|~0,6 1,4 4,4 4,7 4,10|~4,6 5,4 8,4 8,7 8,10',
  n: '0,4 0,10|~0,6 1,4 5,4 5,7 5,10',
  o: '~2.5,4 0,4 0,10 5,10 5,4 2.5,4',
  p: '0,4 0,13|~0,6 0,4 5,4 5,10 0,10 0,8',
  q: '5,4 5,13|~5,6 5,4 0,4 0,10 5,10 5,8',
  r: '0,4 0,10|~0,7 1,4 3,4 4,5',
  s: '~5,5 4,4 0,4 0,7 5,7 5,10 1,10 0,9',
  t: '~2,1 2,7 2,10 4,10 5,9|0,4 4,4',
  u: '~0,4 0,7 0,10 4,10 5,8|5,4 5,10',
  v: '0,4 2.5,10 5,4',
  w: '0,4 2,10 4,5 6,10 8,4',
  x: '0,4 5,10|5,4 0,10',
  y: '0,4 2.5,10|5,4 1,13',
  // With a bar, so that it does not look like a 2.
  z: '0,4 5,4 0,10 5,10|1,7 4,7',
  B: '0,5 0,0 0,10|~0,0 5,0 5,5 0,5|~0,5 6,5 6,10 0,10',
  D: '0,0 0,10|~0,0 6,0 6,10 0,10',
  E: '5,0 0,0 0,10 5,10|0,5 4,5',
  F: '5,0 0,0 0,10|0,5 4,5',
  G: '~6,2 5,0 0,0 0,10 6,10 6,6|6,6 3.5,6',
  H: '0,0 0,10|6,0 6,10|0,5 6,5',
  I: '1,0 1,10',
  J: '~4,0 4,7 4,10 0,10 0,8',
  K: '0,0 0,10|5,0 0,6|2,4 5,10',
  L: '0,0 0,10 5,10',
  M: '0,10 0,0 3.5,6 7,0 7,10',
  O: '~3,0 0,0 0,10 6,10 6,0 3,0',
  P: '0,0 0,10|~0,0 6,0 6,6 0,6',
  Q: '~3,0 0,0 0,10 6,10 6,0 3,0|4,8 7,11',
  R: '0,0 0,10|~0,0 6,0 6,5 0,5|2.5,5 6,10',
  S: '~6,2 5,0 0,0 0,5 6,5 6,10 1,10 0,8',
  T: '0,0 6,0|3,0 3,10',
  U: '~0,0 0,6 0,10 6,10 6,6 6,0',
  V: '0,0 3,10 6,0',
  W: '0,0 2,10 4,3 6,10 8,0',
  X: '0,0 6,10|6,0 0,10',
  Y: '0,0 3,5 6,0|3,5 3,10',
  Z: '0,0 6,0 0,10 6,10',
  C: '~6,2 5,0 0,0 0,10 5,10 6,8',
  N: '0,10 0,0 6,10 6,0',
  A: '0,10 3,0 6,10|1,7 5,7',
  '+': '0,6 6,6|3,3 3,9',
  '-': '0,6 5,6',
  '=': '0,5 6,5|0,8 6,8',
  '/': '4,0 0,11',
  '^': '0,3 2,0 4,3',
  '(': '~3,-1 0,2 0,8 3,11',
  ')': '~0,-1 3,2 3,8 0,11',
  '.': '0.5,9.6 0.5,10',
  ',': '1,9.5 0,12',
  '·': '1,6 1,6.4',
  π: '0,4.5 6,4.5|2,4.5 1,10|~4,4.5 4,8 4,10 6,10',
  '≈': '~0,5.5 1.5,3.5 4,6 6,4|~0,9 1.5,7 4,9.5 6,7.5',
  '×': '0.5,3.5 5.5,8.5|5.5,3.5 0.5,8.5',
  '÷': '0,6 6,6|3,3 3,3.5|3,8.5 3,9',
  '±': '0,5 6,5|3,2 3,8|0,10 6,10',
  '<': '5,3 0,6 5,9',
  '>': '0,3 5,6 0,9',
  '≤': '5,1.5 0,4.5 5,7.5|0,10 5,10',
  '≥': '0,1.5 5,4.5 0,7.5|0,10 5,10',
  '→': '0,6 8,6|5.5,3.5 8,6 5.5,8.5',
  '∞': '~5,6 3,3 0,3 0,9 3,9 5,6 7,3 10,3 10,9 7,9 5,6',
  '|': '0,-1 0,11',
  '[': '2.5,-1 0,-1 0,11 2.5,11',
  ']': '0,-1 2.5,-1 2.5,11 0,11',
  '{': '~3,-1 1,-1 1,5 0,5|~0,5 1,5 1,11 3,11',
  '}': '~0,-1 2,-1 2,5 3,5|~3,5 2,5 2,11 0,11',
  '!': '1,0 1,7|1,9.4 1,10',
  "'": '1,-1 0.5,2',
  ':': '1,5 1,5.5|1,9.5 1,10',
  '%': '6,0 0,10|~1,0 0,0 0,3 2,3 2,0 1,0|~5,7 4,7 4,10 6,10 6,7 5,7',
  '∫': '~6,-2 5,-3.5 3.5,-3 3,1 3,9 2.5,13 1,13.5 0,12',
  '∑': '8,0 8,-2 0,-2 5,5 0,12 8,12 8,10',
  α: '~6,4 4,10 0,10 0,4 4,4 5,10 6,10',
  β: '~0,13 0,2 1,0 5,0 5,5 2,5|~2,5 6,5 6,10 1,10 0,8',
  γ: '~0,4 2,4 3,9 2,13|5,4 3,9',
  θ: '~2.5,0 0,0 0,10 5,10 5,0 2.5,0|0,5 5,5',
  λ: '~0,0 2,0 3,5 5,10|2.7,4 0,10',
  μ: '0,4 0,13|~0,4 0,10 4,10 5,8|5,4 5,10',
  φ: '~2.5,4 0,4 0,10 5,10 5,4 2.5,4|2.5,1 2.5,13',
  ω: '~1,4 0,5 0,10 3.5,10 3.5,6|~3.5,6 3.5,10 7,10 7,5 6,4',
  Δ: '0,10 3.5,0 7,10 0,10',
};

/** The height of a digit in font units. */
export const DIGIT_HEIGHT = 10;

export interface Glyph {
  /** Font units, with y 0 on the line the text stands on and negative above it. */
  strokes: Point[][];
  width: number;
}

const cache = new Map<string, Glyph>();

export function glyph(character: string): Glyph {
  let result = cache.get(character);
  if (!result) {
    const drawing = GLYPHS[character];
    if (!drawing) {
      throw new Error(`Cannot write the character ${character}`);
    }
    const strokes = drawing
      .split('|')
      .map(part =>
        parseStroke(part).map(({x, y}) => ({x, y: y - DIGIT_HEIGHT})),
      );
    result = {strokes, width: Math.max(...strokes.flat().map(p => p.x))};
    cache.set(character, result);
  }
  return result;
}

function parseStroke(text: string): Point[] {
  const points = text
    .replace('~', '')
    .split(' ')
    .map(pair => {
      const [x, y] = pair.split(',').map(Number);
      return {x, y};
    });
  return text.startsWith('~') ? round(round(round(points))) : points;
}

/** Chaikin's method: cuts every corner, keeping the two ends. */
function round(points: Point[]): Point[] {
  const at = (a: Point, b: Point, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const cut = points
    .slice(1)
    .flatMap((p, i) => [at(points[i], p, 0.25), at(points[i], p, 0.75)]);
  return [points[0], ...cut.slice(1, -1), points[points.length - 1]];
}

const POINT_DISTANCE = 4; // Pixels.

/** Adds points along straight lines, as a real pen also leaves many. */
export function densify(points: Point[]): Point[] {
  const dense = [points[0]];
  points.slice(1).forEach((end, i) => {
    const start = points[i];
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / POINT_DISTANCE),
    );
    for (let step = 1; step <= steps; step++) {
      dense.push({
        x: start.x + ((end.x - start.x) * step) / steps,
        y: start.y + ((end.y - start.y) * step) / steps,
      });
    }
  });
  return dense;
}
