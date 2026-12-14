import type {Point, Rect} from 'sn-plugin-lib';
import {boundsOf, typicalHeight} from './bounds';

/**
 * The recognition model likes to finish equations: it can read "2+8=" as "2+8=1". If the
 * pen strokes end with an equals sign, this removes everything after it.
 */
export function dropInventedResult(latex: string, strokes: Point[][]): string {
  if (!endsWithEqualsSign(strokes)) {
    return latex;
  }
  const position = findEqualsSign(latex);
  return position < 0 ? `${latex}=` : latex.slice(0, position + 1);
}

/** Looks for two dashes above each other, with everything else to their left. */
export function endsWithEqualsSign(strokes: Point[][]): boolean {
  const height = typicalHeight(strokes);
  const boxes = strokes.map(stroke => boundsOf([stroke]));
  const dashes = boxes.filter(
    box =>
      width(box) > 2.2 * (box.bottom - box.top) && width(box) > 0.15 * height,
  );
  return dashes.some(upper =>
    dashes.some(lower => {
      if (!isPair(upper, lower)) {
        return false;
      }
      const start = Math.min(upper.left, lower.left);
      const others = boxes.filter(box => box !== upper && box !== lower);
      return (
        others.length > 0 &&
        others.every(box => (box.left + box.right) / 2 < start)
      );
    }),
  );
}

function isPair(upper: Rect, lower: Rect): boolean {
  const gap = (lower.top + lower.bottom - upper.top - upper.bottom) / 2;
  const long = Math.max(width(upper), width(lower));
  const short = Math.min(width(upper), width(lower));
  const overlap =
    Math.min(upper.right, lower.right) - Math.max(upper.left, lower.left);
  return gap > 0 && gap < long && overlap > short / 2 && long < 2.2 * short;
}

/** The first equals sign outside braces, so not the one in \sum_{n=1}. */
function findEqualsSign(latex: string): number {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    if (latex[i] === '\\') {
      i++; // Skip \{ and \}.
    } else if (latex[i] === '{') {
      depth++;
    } else if (latex[i] === '}') {
      depth--;
    } else if (latex[i] === '=' && depth === 0) {
      return i;
    }
  }
  return -1;
}

const width = (box: Rect) => box.right - box.left;
