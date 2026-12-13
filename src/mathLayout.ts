import type {Point} from 'sn-plugin-lib';
import {DIGIT_HEIGHT, densify, glyph} from './handwriting';

/** Drawn math. y 0 is the line it stands on, so `top` is negative. */
interface Box {
  strokes: Point[][];
  width: number;
  top: number;
  bottom: number;
}

export interface Drawing {
  /** Pixels, with the top left corner at (0, 0). */
  strokes: Point[][];
  width: number;
  height: number;
  /** Where a fraction bar or minus sign of the main line sits. */
  middle: number;
}

// Font units, see DIGIT_HEIGHT.
const GAP = 2;
const OPERATOR_GAP = 3;
const SPACE = 4;
const AXIS = -4;
const SCRIPT_SCALE = 0.65;

const SYMBOLS: Record<string, string> = {
  cdot: '·',
  times: '×',
  div: '÷',
  pm: '±',
  pi: 'π',
  infty: '∞',
  to: '→',
  rightarrow: '→',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  approx: '≈',
  lt: '<',
  gt: '>',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  theta: 'θ',
  lambda: 'λ',
  mu: 'μ',
  phi: 'φ',
  varphi: 'φ',
  omega: 'ω',
  Delta: 'Δ',
  int: '∫',
  sum: '∑',
  '{': '{',
  '}': '}',
  '%': '%',
  '|': '|',
  lbrace: '{',
  rbrace: '}',
  vert: '|',
  prime: "'",
};
const SPACES: Record<string, number> = {
  ',': 1,
  ':': 1.5,
  ';': 2,
  ' ': SPACE,
  '!': 0,
  quad: 10,
  qquad: 20,
};
const NAMES = new Set(
  (
    'sin cos tan sec csc cot arcsin arccos arctan sinh cosh tanh ln log exp ' +
    'lim max min'
  ).split(' '),
);
const IGNORED = new Set(
  (
    'displaystyle textstyle limits nolimits big Big bigg Bigg bigl bigr Bigl ' +
    'Bigr biggl biggr'
  ).split(' '),
);
const TEXT = new Set([
  'text',
  'mathrm',
  'operatorname',
  'mathbf',
  'mathit',
  'textbf',
]);
const OPERATORS = new Set([...'+-=≈×÷·±<>≤≥→']);

/** Draws LaTeX with digits of the given height. Throws if it contains something unknown. */
export function drawMath(latex: string, digitHeight: number): Drawing {
  return finish(new Parser(latex).parse(), digitHeight);
}

/** Draws formulas below each other. */
export function drawLines(lines: string[], digitHeight: number): Drawing {
  const boxes = lines.map(latex => new Parser(latex).parse());
  let y = 0;
  const strokes = boxes.flatMap((box, i) => {
    y += i === 0 ? 0 : boxes[i - 1].bottom + DIGIT_HEIGHT * 0.8 - box.top;
    return move(box, 0, y).strokes;
  });
  return finish(
    {
      strokes,
      width: Math.max(...boxes.map(box => box.width)),
      top: boxes[0].top,
      bottom: y + boxes[boxes.length - 1].bottom,
    },
    digitHeight,
  );
}

function finish(box: Box, digitHeight: number): Drawing {
  const scale = digitHeight / DIGIT_HEIGHT;
  return {
    strokes: box.strokes.map(stroke =>
      densify(stroke.map(p => ({x: p.x * scale, y: (p.y - box.top) * scale}))),
    ),
    width: box.width * scale,
    height: (box.bottom - box.top) * scale,
    middle: (AXIS - box.top) * scale,
  };
}

class Parser {
  private readonly tokens: string[];
  private position = 0;

  constructor(latex: string) {
    this.tokens = latex.match(/\\[A-Za-z]+|\\.|\s+|[^\\]/g) ?? [];
  }

  parse(): Box {
    const box = this.row(() => false);
    if (this.position < this.tokens.length || box.strokes.length === 0) {
      throw new Error('This formula cannot be drawn.');
    }
    return box;
  }

  /** Reads side by side parts up to a token that ends the row, which is left unread. */
  private row(ends: (token: string) => boolean): Box {
    let row = EMPTY;
    let previous: 'start' | 'operator' | 'part' = 'start';
    for (;;) {
      this.skipSpaces();
      const token = this.tokens[this.position];
      if (token === undefined || token === '}' || ends(token)) {
        return row;
      }
      const name = token.startsWith('\\') ? token.slice(1) : null;
      if (name !== null && name in SPACES) {
        this.position++;
        row = {...row, width: row.width + SPACES[name]};
        continue;
      }
      if (name !== null && IGNORED.has(name)) {
        this.position++;
        continue;
      }
      const symbol = name === null ? token : SYMBOLS[name];
      const isOperator = symbol !== undefined && OPERATORS.has(symbol);
      // A minus at the start or after another operator is a sign and stays close.
      const isSign =
        isOperator && previous !== 'part' && '+-±'.includes(symbol);
      const gap =
        previous === 'start'
          ? 0
          : isOperator || previous === 'operator'
          ? OPERATOR_GAP
          : GAP;
      row = beside(row, this.scripts(this.part(), name), gap);
      if (isSign) {
        previous = 'start';
        row = {...row, width: row.width + 1};
      } else {
        previous = isOperator ? 'operator' : 'part';
      }
      if (name !== null && (NAMES.has(name) || name === 'operatorname')) {
        row = {...row, width: row.width + 1};
      }
    }
  }

  /** Reads one symbol, group or command. */
  private part(): Box {
    this.skipSpaces();
    const token = this.tokens[this.position++];
    if (token === undefined) {
      throw new Error('The formula is incomplete.');
    }
    if (token === '{') {
      const box = this.row(() => false);
      this.expect('}');
      return box;
    }
    if (!token.startsWith('\\')) {
      return character(token);
    }
    const name = token.slice(1);
    if (name in SYMBOLS) {
      return character(SYMBOLS[name]);
    }
    if (NAMES.has(name)) {
      return text(name);
    }
    if (TEXT.has(name)) {
      return text(this.rawGroup());
    }
    if (/^[dt]?frac$/.test(name)) {
      return fraction(this.part(), this.part());
    }
    if (name === 'sqrt') {
      let index: Box | null = null;
      this.skipSpaces();
      if (this.tokens[this.position] === '[') {
        this.position++;
        index = this.row(t => t === ']');
        this.expect(']');
      }
      return root(this.part(), index);
    }
    if (name === 'left') {
      const open = this.delimiter();
      const inside = this.row(t => t === '\\right');
      this.expect('\\right');
      return fenced(open, inside, this.delimiter());
    }
    throw new Error(`Cannot draw ${token}`);
  }

  /** Adds any exponent and index that follow a part. */
  private scripts(base: Box, name: string | null): Box {
    let above: Box | null = null;
    let below: Box | null = null;
    for (;;) {
      this.skipSpaces();
      const token = this.tokens[this.position];
      if (token === '\\limits' || token === '\\nolimits') {
        this.position++;
      } else if (token === '^' && !above) {
        this.position++;
        above = scaled(this.part(), SCRIPT_SCALE);
      } else if (token === '_' && !below) {
        this.position++;
        below = scaled(this.part(), SCRIPT_SCALE);
      } else {
        break;
      }
    }
    if (!above && !below) {
      return base;
    }
    return name === 'sum' || name === 'lim'
      ? stacked(base, above, below)
      : indexed(base, above, below, name === 'int');
  }

  private delimiter(): string | null {
    this.skipSpaces();
    const token = this.tokens[this.position++];
    if (token === '.') {
      return null;
    }
    return token?.startsWith('\\') ? SYMBOLS[token.slice(1)] : token;
  }

  private rawGroup(): string {
    this.expect('{');
    const end = this.tokens.indexOf('}', this.position);
    if (end < 0) {
      throw new Error('The formula is incomplete.');
    }
    const raw = this.tokens.slice(this.position, end).join('');
    this.position = end + 1;
    return raw;
  }

  private expect(token: string) {
    this.skipSpaces();
    if (this.tokens[this.position++] !== token) {
      throw new Error(`The formula is missing ${token}`);
    }
  }

  private skipSpaces() {
    while (/^\s+$/.test(this.tokens[this.position] ?? '')) {
      this.position++;
    }
  }
}

const EMPTY: Box = {strokes: [], width: 0, top: -DIGIT_HEIGHT, bottom: 0};

function character(c: string): Box {
  const {strokes, width} = glyph(c);
  const ys = strokes.flat().map(p => p.y);
  return {
    strokes,
    width,
    top: Math.min(-DIGIT_HEIGHT, ...ys),
    bottom: Math.max(0, ...ys),
  };
}

function text(value: string): Box {
  let box = EMPTY;
  for (const c of value) {
    box =
      c === ' '
        ? {...box, width: box.width + SPACE}
        : beside(box, character(c), box.width === 0 ? 0 : GAP);
  }
  return box;
}

function move(box: Box, x: number, y: number): Box {
  return {
    strokes: box.strokes.map(stroke =>
      stroke.map(p => ({x: p.x + x, y: p.y + y})),
    ),
    width: box.width,
    top: box.top + y,
    bottom: box.bottom + y,
  };
}

function scaled(box: Box, factor: number): Box {
  return {
    strokes: box.strokes.map(stroke =>
      stroke.map(p => ({x: p.x * factor, y: p.y * factor})),
    ),
    width: box.width * factor,
    top: box.top * factor,
    bottom: box.bottom * factor,
  };
}

/** Puts boxes that are already in position on one drawing. */
function combine(width: number, ...boxes: Box[]): Box {
  return {
    strokes: boxes.flatMap(box => box.strokes),
    width,
    top: Math.min(...boxes.map(box => box.top)),
    bottom: Math.max(...boxes.map(box => box.bottom)),
  };
}

function beside(left: Box, right: Box, gap: number): Box {
  const x = left.width + gap;
  return combine(x + right.width, left, move(right, x, 0));
}

function line(...points: [number, number][]): Box {
  const ys = points.map(([, y]) => y);
  return {
    strokes: [points.map(([x, y]) => ({x, y}))],
    width: Math.max(...points.map(([x]) => x)),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

function fraction(top: Box, bottom: Box): Box {
  const width = Math.max(top.width, bottom.width) + 2;
  return combine(
    width,
    move(top, (width - top.width) / 2, AXIS - 2 - top.bottom),
    line([0, AXIS], [width, AXIS]),
    move(bottom, (width - bottom.width) / 2, AXIS + 2 - bottom.top),
  );
}

function root(inside: Box, index: Box | null): Box {
  const small = index && scaled(index, 0.5);
  const hook = Math.max(0, (small?.width ?? 0) - 2);
  const top = inside.top - 2;
  const start = hook + 5;
  const end = start + inside.width + 1;
  const sign = line(
    [hook, AXIS],
    [hook + 1, AXIS - 0.5],
    [hook + 2.5, inside.bottom],
    [hook + 4, top],
    [end, top],
  );
  const parts = [sign, move(inside, start, 0)];
  if (small) {
    parts.push(move(small, 0, AXIS - 1.5 - small.bottom));
  }
  return combine(end, ...parts);
}

/** Stretches brackets to the height of what is inside. */
function fenced(open: string | null, inside: Box, close: string | null): Box {
  const stretch = (c: string | null): Box => {
    if (c === null) {
      return {...EMPTY, top: inside.top, bottom: inside.bottom};
    }
    const box = character(c);
    const factor = (inside.bottom - inside.top + 2) / (box.bottom - box.top);
    if (factor <= 1) {
      return box;
    }
    return {
      ...box,
      strokes: box.strokes.map(stroke =>
        stroke.map(p => ({
          x: p.x,
          y: inside.top - 1 + (p.y - box.top) * factor,
        })),
      ),
      top: inside.top - 1,
      bottom: inside.bottom + 1,
    };
  };
  return beside(
    beside(stretch(open), inside, open === null ? 0 : GAP),
    stretch(close),
    GAP,
  );
}

function indexed(
  base: Box,
  above: Box | null,
  below: Box | null,
  integral: boolean,
): Box {
  const parts = [base];
  const x = base.width + 1;
  if (above) {
    // An exponent sits higher on a tall base, such as a fraction in brackets.
    const bottom = integral ? base.top + 4 : Math.min(-6, base.top + 4);
    parts.push(move(above, x, bottom - above.bottom));
  }
  if (below) {
    const top = integral ? base.bottom - 4 : Math.max(-2, base.bottom - 3);
    parts.push(move(below, integral ? x - 2 : x, top - below.top));
  }
  return combine(x + Math.max(above?.width ?? 0, below?.width ?? 0), ...parts);
}

function stacked(base: Box, above: Box | null, below: Box | null): Box {
  const width = Math.max(base.width, above?.width ?? 0, below?.width ?? 0);
  const center = (box: Box) => (width - box.width) / 2;
  const parts = [move(base, center(base), 0)];
  if (above) {
    parts.push(move(above, center(above), base.top - 1.5 - above.bottom));
  }
  if (below) {
    parts.push(move(below, center(below), base.bottom + 1.5 - below.top));
  }
  return combine(width, ...parts);
}
