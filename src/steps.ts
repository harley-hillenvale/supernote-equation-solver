import type {MathJsonExpression} from '@cortex-js/compute-engine/latex-syntax';
import {toLatex, wantsDecimals} from './answer';
import {drawMath} from './mathLayout';
import {
  convert,
  isRoot,
  parse,
  substitute,
  toNumber,
  type DefiniteIntegral,
  type Solution,
} from './solver';

// nerdamer does not tell how it solves something, so the steps are worked out here. They
// are only used if they lead to its answer.

/** In lowest terms, with a positive denominator. */
type Fraction = [numerator: number, denominator: number];
/** The coefficients, starting with the constant. The last one is not zero. */
type Polynomial = Fraction[];
/** The left and the right side. */
type Equation = [Polynomial, Polynomial];

/** Thrown if there are no steps to show. */
class NoSteps extends Error {}

const ZERO: Fraction = [0, 1];
const ONE: Fraction = [1, 1];
const MINUS_ONE: Fraction = [-1, 1];
const MAX_DEGREE = 6;

/**
 * What to write between the equation and its answer, as LaTeX. Empty if the answer
 * follows directly, or if this kind of problem cannot be explained.
 */
export function explain(solution: Solution, latex: string): string[] {
  try {
    const steps = solution.integral
      ? integralSteps(solution.integral, latex)
      : equationSteps(solution, latex);
    steps.forEach(step => drawMath(step, 1)); // Throws if it cannot be written.
    return steps;
  } catch (e) {
    if (!(e instanceof NoSteps)) {
      console.warn('Finding the steps failed', e);
    }
    return [];
  }
}

function integralSteps(
  {variable, from, to, antiderivative, result}: DefiniteIntegral,
  latex: string,
): string[] {
  const limit = (value: string) => {
    const bare = value.replace(/^\((.*)\)$/, '$1');
    return /^-?[\d.]+$/.test(bare) ? bare : toLatex(value);
  };
  const steps = [
    `=\\left[${toLatex(antiderivative)}\\right]_{${limit(from)}}^{${limit(
      to,
    )}}`,
  ];
  if (wantsDecimals(latex) || /Infinity/.test(from + to)) {
    return steps;
  }
  const [end, start] = [to, from].map(value =>
    toLatexValue(substitute(antiderivative, variable, value)),
  );
  const difference = end.value - start.value;
  if (!isClose(difference, toNumber(result))) {
    throw new NoSteps();
  }
  const isSum = /^-|[+-]/.test(start.latex.replace(/\{[^{}]*\}/g, ''));
  steps.push(
    `=${end.latex}-${isSum ? `\\left(${start.latex}\\right)` : start.latex}`,
  );
  // The answer may look the same, as in e-1.
  return steps.filter(step => step !== `=${toLatex(result)}`);
}

function toLatexValue(expression: string) {
  return {latex: toLatex(expression), value: toNumber(expression)};
}

function equationSteps({results, variable}: Solution, latex: string): string[] {
  const tree = parse(latex);
  if (
    variable === null ||
    !/^[A-Za-z](_[A-Za-z\d])?$/.test(variable) ||
    !Array.isArray(tree)
  ) {
    throw new NoSteps();
  }
  const sides = tree.slice(1) as MathJsonExpression[];
  const equation = sides.map(side => polynomial(side, variable)) as Equation;
  const asDecimals = wantsDecimals(latex);

  const steps =
    productSteps(sides, equation, variable, asDecimals) ??
    polynomialSteps(
      equation,
      sides.every(side => isSimplified(side, variable)),
      variable,
      asDecimals,
      results,
    );
  const roots = results[0] === 'No real solution' ? [] : results;
  if (!steps.every(step => fits(step, variable, roots))) {
    throw new NoSteps();
  }
  return steps;
}

/** Puts every solution into a step, to be sure that it is right. */
function fits(step: string, variable: string, roots: string[]): boolean {
  const equations = step
    .split('\\text{ or }')
    .flatMap(part =>
      part.includes('\\pm')
        ? [part.replace('\\pm', '+'), part.replace('\\pm', '-')]
        : [part],
    )
    .map(part => {
      const tree = parse(part) as unknown as MathJsonExpression[];
      return [convert(tree[1]), convert(tree[2])];
    });
  return roots.every(root =>
    equations.some(sides => isRoot(sides, variable, root)),
  );
}

/** (x-2)(x+3)=0: each factor can be zero. Returns null for other equations. */
function productSteps(
  sides: MathJsonExpression[],
  equation: Equation,
  variable: string,
  asDecimals: boolean,
): string[] | null {
  const zero = equation.findIndex(side => side.length === 0);
  if (zero < 0) {
    return null;
  }
  const factors = factorsOf(sides[1 - zero])
    .map(factor => polynomial(factor, variable))
    .filter(factor => factor.length !== 1);
  if (
    factors.length < 2 ||
    factors.some(factor => factor.length !== 2) ||
    factors.every(factor => isZero(factor[0]))
  ) {
    return null;
  }
  const parts = factors.map(
    factor => `${write(factor, variable, asDecimals)}=0`,
  );
  return [[...new Set(parts)].join('\\text{ or }')];
}

function factorsOf(node: MathJsonExpression): MathJsonExpression[] {
  if (Array.isArray(node)) {
    const [operator, ...args] = node as [string, ...MathJsonExpression[]];
    switch (operator) {
      case 'Multiply':
      case 'InvisibleOperator':
        return args.flatMap(factorsOf);
      case 'Negate':
        return factorsOf(args[0]);
      case 'Delimiter':
        return factorsOf(args[0]);
      case 'Square':
        return [args[0], args[0]].flatMap(factorsOf);
      case 'Power':
        if (
          typeof args[1] === 'number' &&
          Number.isInteger(args[1]) &&
          args[1] > 0 &&
          args[1] <= MAX_DEGREE
        ) {
          return Array<MathJsonExpression>(args[1])
            .fill(args[0])
            .flatMap(factorsOf);
        }
    }
  }
  return [node];
}

function polynomialSteps(
  equation: Equation,
  simplified: boolean,
  variable: string,
  asDecimals: boolean,
  results: string[],
): string[] {
  const steps: string[] = [];
  const show = (p: Polynomial) => write(p, variable, asDecimals);
  let last = simplified ? equation.map(show).join('=') : '';
  const emit = (left: Polynomial, right: Polynomial) => {
    const step = `${show(left)}=${show(right)}`;
    const isAnswer = show(left) === variable && right.length <= 1;
    if (step !== last && !isAnswer) {
      steps.push(step);
      last = step;
    }
  };

  let [left, right] = equation;
  if (left.length <= 1) {
    [left, right] = [right, left]; // 13=2x+5
  }
  const inVariable = [...left.slice(1), ...right.slice(1)];
  if (!asDecimals && inVariable.some(([, denominator]) => denominator > 1)) {
    const factor: Fraction = [
      [...left, ...right].reduce((all, [, d]) => lcm(all, d), 1),
      1,
    ];
    [left, right] = [scale(left, factor), scale(right, factor)];
  }
  emit(left, right);

  const difference = add(left, scale(right, MINUS_ONE));
  if (difference.length === 2) {
    linearSteps();
  } else if (difference.length === 3) {
    quadraticSteps();
  } else {
    throw new NoSteps();
  }
  return steps;

  function linearSteps() {
    const [constant, coefficient] = difference;
    expectRoots([toValue(divide(negate(constant), coefficient))]);
    if (right.length > 1) {
      const moved = trim([ZERO, ...right.slice(1)]);
      left = add(left, scale(moved, MINUS_ONE));
      right = trim(right.slice(0, 1));
    }
    emit(left, right);
    const known = trim([left[0]]);
    emit(
      add(left, scale(known, MINUS_ONE)),
      add(right, scale(known, MINUS_ONE)),
    );
  }

  function quadraticSteps() {
    const [constant, middle, leading] = difference;
    if (isZero(middle)) {
      const square = divide(negate(constant), leading);
      emit([ZERO, ZERO, leading], trim([negate(constant)]));
      emit([ZERO, ZERO, ONE], trim([square]));
      const value = toValue(square);
      expectRoots(
        value < 0
          ? []
          : value === 0
          ? [0]
          : [Math.sqrt(value), -Math.sqrt(value)],
      );
      // The root of 2 is the answer already, but the root of 9 is 3.
      if (value > 0 && !(square[1] === 1 && isSquareFree(square[0]))) {
        steps.push(`${variable}=\\pm\\sqrt{${number(square, asDecimals)}}`);
      }
      return;
    }

    emit(difference, []);
    const whole = toWholeNumbers(difference);
    emit(whole, []);
    const [c, b, a] = whole.map(([numerator]) => numerator);
    const discriminant = safe(safe(b * b) - safe(4 * a * c));
    if (discriminant < 0) {
      expectRoots([]);
    } else {
      const root = Math.sqrt(discriminant);
      expectRoots(
        discriminant === 0
          ? [-b / (2 * a)]
          : [(-b + root) / (2 * a), (-b - root) / (2 * a)],
      );
      if (Number.isInteger(root)) {
        steps.push(`${factored(a, b, root)}=0`);
        return;
      }
    }
    const inBrackets = (n: number) => (n < 0 ? `(${n})` : `${n}`);
    steps.push(
      `${variable}=\\frac{${-b}\\pm\\sqrt{${inBrackets(
        b,
      )}^{2}-4\\cdot ${a}\\cdot ${inBrackets(c)}}}{2\\cdot ${a}}`,
      `${variable}=\\frac{${-b}\\pm\\sqrt{${discriminant}}}{${2 * a}}`,
    );
  }

  /** The coefficients have no common factor, so those of the factors have none either. */
  function factored(a: number, b: number, root: number): string {
    const roots = [fraction(-b + root, 2 * a), fraction(-b - root, 2 * a)];
    const position = (r: Fraction) =>
      isZero(r)
        ? -1 // x(x+5) rather than (x+5)x.
        : results.findIndex(result => isClose(toNumber(result), toValue(r)));
    const factors = roots
      .sort((r, s) => position(r) - position(s))
      .map(([n, d]) => show([fraction(-n, 1), [d, 1]]))
      .map(factor => (factor === variable ? factor : `(${factor})`));
    return factors[0] === factors[1] ? `${factors[0]}^{2}` : factors.join('');
  }

  function expectRoots(roots: number[]) {
    const expected =
      results[0] === 'No real solution'
        ? []
        : results.map(result => toNumber(result));
    if (
      roots.length !== expected.length ||
      !roots.every(root => expected.some(value => isClose(root, value)))
    ) {
      throw new NoSteps();
    }
  }
}

/** True for a sum like x^2+3x-1, without anything left to work out. */
function isSimplified(side: MathJsonExpression, variable: string): boolean {
  const degrees = termsOf(side).map(term => {
    const factors = productOf(term);
    const numbers = factors.filter(isNumber).length;
    const powers = factors.filter(factor => isPower(factor, variable)).length;
    const isQuotient =
      factors.length === 1 &&
      Array.isArray(term) &&
      term[0] === 'Divide' &&
      isPower(term[1] as MathJsonExpression, variable) &&
      isNumber(term[2] as MathJsonExpression);
    return isQuotient ||
      (numbers + powers === factors.length && numbers <= 1 && powers <= 1)
      ? polynomial(term, variable).length
      : null;
  });
  return !degrees.includes(null) && new Set(degrees).size === degrees.length;
}

function termsOf(node: MathJsonExpression): MathJsonExpression[] {
  return Array.isArray(node) &&
    ['Add', 'Subtract', 'Negate'].includes(node[0] as string)
    ? (node.slice(1) as MathJsonExpression[]).flatMap(termsOf)
    : [node];
}

function productOf(node: MathJsonExpression): MathJsonExpression[] {
  return Array.isArray(node) &&
    ['Multiply', 'InvisibleOperator'].includes(node[0] as string)
    ? (node.slice(1) as MathJsonExpression[])
    : [node];
}

function isPower(node: MathJsonExpression, variable: string): boolean {
  return (
    node === variable ||
    (Array.isArray(node) && node[0] === 'Power' && node[1] === variable)
  );
}

function isNumber(node: MathJsonExpression): boolean {
  if (Array.isArray(node) && node[0] === 'Divide') {
    const [n, d] = (node.slice(1) as MathJsonExpression[]).map(literal);
    return n !== null && d !== null && d[0] !== 0 && gcd(n[0], d[0]) === 1;
  }
  return literal(node) !== null;
}

function literal(node: MathJsonExpression): Fraction | null {
  const text =
    typeof node === 'object' && 'num' in node ? node.num : String(node);
  const match = /^([+-]?\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    return null;
  }
  const decimals = match[2] ?? '';
  return fraction(Number(match[1] + decimals), 10 ** decimals.length);
}

/** Multiplies everything out. Throws NoSteps if the expression is not a polynomial. */
function polynomial(node: MathJsonExpression, variable: string): Polynomial {
  if (node === variable) {
    return [ZERO, ONE];
  }
  const value = literal(node);
  if (value) {
    return trim([value]);
  }
  if (!Array.isArray(node)) {
    throw new NoSteps();
  }
  const [operator, ...parts] = node as [string, ...MathJsonExpression[]];
  const args = () => parts.map(part => polynomial(part, variable));
  switch (operator) {
    case 'Add':
      return args().reduce(add);
    case 'Subtract':
      return args().reduce((p, q) => add(p, scale(q, MINUS_ONE)));
    case 'Negate':
      return scale(args()[0], MINUS_ONE);
    case 'Delimiter':
      return args()[0];
    case 'Multiply':
      return args().reduce(multiply);
    case 'InvisibleOperator':
      // The solver knows how to read mixed numbers, such as 2 1/2.
      if (parts.length === 2 && parts.every(isNumber)) {
        throw new NoSteps();
      }
      return args().reduce(multiply);
    case 'Divide':
    case 'Rational': {
      const [p, q] = args();
      if (q.length !== 1) {
        throw new NoSteps();
      }
      return scale(p, divide(ONE, q[0]));
    }
    case 'Square':
    case 'Power': {
      const base = args()[0];
      const exponent = operator === 'Square' ? 2 : literal(parts[1])?.[0];
      const isWhole = operator === 'Square' || literal(parts[1])?.[1] === 1;
      if (!exponent || !isWhole || exponent < 1 || exponent > MAX_DEGREE) {
        throw new NoSteps();
      }
      return Array<Polynomial>(exponent).fill(base).reduce(multiply);
    }
  }
  throw new NoSteps();
}

function write(p: Polynomial, variable: string, asDecimals: boolean): string {
  let text = '';
  for (let degree = p.length - 1; degree >= 0; degree--) {
    const [n, d] = p[degree];
    if (n === 0) {
      continue;
    }
    const size = number([Math.abs(n), d], asDecimals);
    const power =
      degree === 0 ? '' : degree === 1 ? variable : `${variable}^{${degree}}`;
    text += n < 0 ? '-' : text === '' ? '' : '+';
    text += size === '1' && power !== '' ? power : size + power;
  }
  return text || '0';
}

function number([n, d]: Fraction, asDecimals: boolean): string {
  if (d === 1) {
    return String(n);
  }
  if (!asDecimals) {
    return `${n < 0 ? '-' : ''}\\frac{${Math.abs(n)}}{${d}}`;
  }
  const decimal = String(n / d);
  // Not rounded: 1/3 has no decimals to continue with.
  if (!/^-?\d+\.\d{1,6}$/.test(decimal)) {
    throw new NoSteps();
  }
  return decimal;
}

function add(p: Polynomial, q: Polynomial): Polynomial {
  const length = Math.max(p.length, q.length);
  return trim(
    Array.from({length}, (_, i) => {
      const [a, b] = p[i] ?? ZERO;
      const [c, d] = q[i] ?? ZERO;
      return fraction(safe(a * d) + safe(c * b), b * d);
    }),
  );
}

function multiply(p: Polynomial, q: Polynomial): Polynomial {
  return q.reduce<Polynomial>(
    (sum, factor, i) =>
      add(sum, [...Array<Fraction>(i).fill(ZERO), ...scale(p, factor)]),
    [],
  );
}

function scale(p: Polynomial, [n, d]: Fraction): Polynomial {
  return trim(p.map(([a, b]) => fraction(a * n, b * d)));
}

function trim(p: Polynomial): Polynomial {
  const end = p.length;
  return end > 0 && isZero(p[end - 1]) ? trim(p.slice(0, -1)) : p;
}

/** Divides by the common factor, and makes the leading coefficient positive. */
function toWholeNumbers(p: Polynomial): Polynomial {
  const denominator = p.reduce((all, [, d]) => lcm(all, d), 1);
  const whole = scale(p, [denominator, 1]);
  const common = whole.reduce((all, [n]) => gcd(all, n), 0);
  const sign = whole[whole.length - 1][0] < 0 ? -1 : 1;
  return scale(whole, fraction(sign, common));
}

function fraction(n: number, d: number): Fraction {
  if (d === 0) {
    throw new NoSteps();
  }
  const divisor = gcd(safe(n), safe(d)) * Math.sign(d);
  // Adding 0 turns -0 into 0.
  return [n / divisor + 0, d / divisor];
}

const negate = ([n, d]: Fraction): Fraction => [0 - n, d];
const divide = ([a, b]: Fraction, [c, d]: Fraction) => fraction(a * d, b * c);
const isZero = ([n]: Fraction) => n === 0;
const toValue = ([n, d]: Fraction) => n / d;
const lcm = (a: number, b: number) => safe((a / gcd(a, b)) * b);

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

/** Larger numbers are not exact. */
function safe(n: number): number {
  if (!Number.isSafeInteger(n)) {
    throw new NoSteps();
  }
  return n;
}

function isSquareFree(n: number): boolean {
  if (n === 1) {
    return false; // Its root can be taken.
  }
  // Large numbers are not worth the wait. The extra step does no harm.
  for (let i = 2; i * i <= n; i++) {
    if (n % (i * i) === 0 || i > 10000) {
      return false;
    }
  }
  return true;
}

function isClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
}
