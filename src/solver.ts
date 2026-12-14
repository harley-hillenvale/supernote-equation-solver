import {
  LatexSyntax,
  type MathJsonExpression,
} from '@cortex-js/compute-engine/latex-syntax';
import nerdamer from 'nerdamer';

export interface Solution {
  /** What was solved, in nerdamer's notation. */
  input: string;
  /** One entry per root for an equation, otherwise the single result. */
  results: string[];
  /** The unknown that was solved for, if the input was an equation. */
  variable: string | null;
  /** How the result was found, if it is an integral between limits with an exact result. */
  integral?: DefiniteIntegral;
}

/** All in nerdamer's notation. */
export interface DefiniteIntegral {
  variable: string;
  from: string;
  to: string;
  antiderivative: string;
  result: string;
}

/** A problem with the math itself. The message is meant for the user. */
export class CannotSolve extends Error {}

// Only the parser of compute-engine is used: the whole library is 10x the size and
// takes seconds to start on the device.
const syntax = new LatexSyntax();

const CONSTANTS: Record<string, string> = {
  Pi: 'pi',
  ExponentialE: 'e',
  ImaginaryUnit: 'i',
  PositiveInfinity: 'Infinity',
};

// MathJSON name -> nerdamer function of one argument. nerdamer's log is the natural one.
const FUNCTIONS: Record<string, string> = {
  Sqrt: 'sqrt',
  Abs: 'abs',
  Factorial: 'factorial',
  Exp: 'exp',
  Ln: 'log',
  Sin: 'sin',
  Cos: 'cos',
  Tan: 'tan',
  Sec: 'sec',
  Csc: 'csc',
  Cot: 'cot',
  Arcsin: 'asin',
  Arccos: 'acos',
  Arctan: 'atan',
  Sinh: 'sinh',
  Cosh: 'cosh',
  Tanh: 'tanh',
};

export function parse(latex: string): MathJsonExpression | null {
  // People write "12 x 7 =" to ask for the answer.
  return syntax.parse(latex.trim().replace(/(\\[,;:! ]|\s|=)+$/, ''));
}

export function solve(latex: string): Solution {
  const tree = parse(latex);
  if (tree === null || tree === 'Nothing') {
    throw new CannotSolve('There is nothing to solve.');
  }
  if (Array.isArray(tree) && tree[0] === 'Equal') {
    return solveEquation(tree);
  }
  const input = convert(tree);
  // Not evaluated: that would turn exact results such as 2^(1/2) into decimals.
  const integral = exactIntegral(tree);
  const result = integral?.result ?? nerdamer(input).toString();
  if (/integrate|defint|limit|diff|sum\(/.test(result)) {
    throw new CannotSolve('This is beyond what the solver can do.');
  }
  return {
    input,
    results: [isIndefiniteIntegral(tree) ? `${result}+C` : result],
    variable: null,
    ...(integral && {integral}),
  };
}

function solveEquation(tree: readonly unknown[]): Solution {
  if (tree.length !== 3) {
    throw new CannotSolve('Please select one equation at a time.');
  }
  const left = convert(tree[1] as MathJsonExpression);
  const right = convert(tree[2] as MathJsonExpression);
  const input = `${left}=${right}`;
  const difference = nerdamer(`(${left})-(${right})`);
  const unknowns = difference.variables();

  if (unknowns.length > 1) {
    throw new CannotSolve(
      `There is more than one unknown: ${unknowns.join(', ')}.`,
    );
  }
  if (unknowns.length === 0) {
    // Nothing is left to solve for: it holds always or never.
    const holds = Math.abs(toNumber(difference.toString())) < 1e-9;
    return {
      input,
      results: [holds ? 'Always true' : 'No solution'],
      variable: null,
    };
  }

  const variable = unknowns[0];
  // The library's types leave this method out.
  const equation = nerdamer(input) as unknown as {
    solveFor(name: string): unknown;
  };
  const candidates = splitRoots(String(equation.solveFor(variable)));
  if (candidates.length === 0) {
    // Not the same as having no solution: x^x=3 has one, for example.
    throw new CannotSolve('No solution was found, but there may be one.');
  }
  const roots = candidates
    .filter(root => !/\bi\b/.test(root))
    .filter(root => isRoot([left, right], variable, root));
  return {
    input,
    results: roots.length > 0 ? roots : ['No real solution'],
    variable,
  };
}

/** nerdamer lists roots as {a, b}. Commas inside brackets belong to a function. */
function splitRoots(set: string): string[] {
  const roots: string[] = [];
  let depth = 0;
  let root = '';
  for (const character of set.replace(/^\{|\}$/g, '')) {
    if (character === ',' && depth === 0) {
      roots.push(root);
      root = '';
      continue;
    }
    depth += character === '(' ? 1 : character === ')' ? -1 : 0;
    root += character;
  }
  return [...roots, root]
    .map(r => r.trim().replace(/_n/g, 'n'))
    .filter(r => r !== '');
}

/** Puts a root back into the equation, as solvers can return ones that don't fit. */
export function isRoot(
  sides: string[],
  variable: string,
  root: string,
): boolean {
  // n stands for any whole number in periodic solutions.
  const value = toNumber(root.replace(/\bn\b/g, '(1)'));
  const [left, right] = sides.map(side => toNumber(side, variable, value));
  const size = Math.max(1, Math.abs(value), Math.abs(left), Math.abs(right));
  return Math.abs(left - right) < 1e-6 * size;
}

/**
 * The value of an expression, or NaN if it is not a real number. This does not use
 * nerdamer's evaluate(), whose exact arithmetic fails on input such as 1.8255^1.8255.
 */
export function toNumber(
  expression: string,
  variable?: string,
  value?: number,
): number {
  const parsed = nerdamer(expression) as unknown as {
    buildFunction(names: string[]): (...values: number[]) => number;
  };
  return variable === undefined
    ? Number(parsed.buildFunction([])())
    : Number(parsed.buildFunction([variable])(value!));
}

export function substitute(
  expression: string,
  variable: string,
  value: string,
) {
  return expression.replace(new RegExp(`\\b${variable}\\b`, 'g'), `(${value})`);
}

/**
 * nerdamer only integrates between limits numerically. This gives 1/3 rather than
 * 0.333 when the antiderivative is known and agrees with that number.
 */
function exactIntegral(tree: MathJsonExpression): DefiniteIntegral | null {
  if (
    !Array.isArray(tree) ||
    tree[0] !== 'Integrate' ||
    !Array.isArray(tree[2])
  ) {
    return null;
  }
  try {
    const [variable, from, to] = range(
      tree[2] as unknown as MathJsonExpression,
    );
    const antiderivative = nerdamer(
      `integrate(${convert(tree[1] as MathJsonExpression)},${variable})`,
    ).toString();
    const exact = nerdamer(
      `(${substitute(antiderivative, variable, to)})-(${substitute(
        antiderivative,
        variable,
        from,
      )})`,
    ).toString();
    const numeric = toNumber(convert(tree));
    return Math.abs(toNumber(exact) - numeric) <
      1e-6 * Math.max(1, Math.abs(numeric))
      ? {variable, from, to, antiderivative, result: exact}
      : null;
  } catch {
    return null;
  }
}

export function convert(node: MathJsonExpression): string {
  if (typeof node === 'number') {
    return String(node);
  }
  if (typeof node === 'string') {
    if (/^[+-]?\d/.test(node)) {
      return node;
    }
    const name = CONSTANTS[node] ?? node;
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) {
      throw new CannotSolve(`The symbol ${name} is not supported.`);
    }
    return name;
  }
  if (!Array.isArray(node)) {
    const literal = node as {num?: string; sym?: string};
    if (literal.num !== undefined) {
      return `(${literal.num})`;
    }
    if (literal.sym !== undefined) {
      return convert(literal.sym);
    }
    throw new CannotSolve('Part of this could not be read.');
  }

  const [operator, ...args] = node as [string, ...MathJsonExpression[]];
  const all = () => args.map(a => `(${convert(a)})`);
  const one = () => convert(args[0]);
  switch (operator) {
    case 'Add':
      return all().join('+');
    case 'Subtract':
      return all().join('-');
    case 'Negate':
      return `-(${one()})`;
    case 'Multiply':
      return all().join('*');
    case 'InvisibleOperator':
      return joinMixedNumbers(args)
        .map(a => `(${convert(a)})`)
        .join('*');
    case 'Divide':
    case 'Rational':
      return all().join('/');
    case 'Power':
      return all().join('^');
    case 'Square':
      return `(${one()})^2`;
    case 'Delimiter':
      return one();
    case 'Root':
      return `(${one()})^(1/(${convert(args[1])}))`;
    case 'Lb':
      return `log(${one()},2)`;
    case 'Log':
      return `log(${one()},${args.length > 1 ? convert(args[1]) : 10})`;
    case 'D':
      return `diff(${one()},${convert(args[1])})`;
    case 'Integrate':
      return convertIntegral(args);
    case 'Limit': {
      const [, body, variable] = args[0] as unknown as MathJsonExpression[];
      return `limit(${convert(body)},${convert(variable)},${convert(args[1])})`;
    }
    case 'Sum': {
      const [variable, from, to] = range(args[1]);
      return `sum(${one()},${variable},${from},${to})`;
    }
  }
  if (FUNCTIONS[operator] && args.length === 1) {
    return `${FUNCTIONS[operator]}(${one()})`;
  }
  throw new CannotSolve(
    operator === 'Error'
      ? 'Part of this could not be read.'
      : `${operator} is not supported yet.`,
  );
}

function convertIntegral(args: MathJsonExpression[]): string {
  const body = convert(args[0]);
  if (!Array.isArray(args[1])) {
    return `integrate(${body},${convert(args[1])})`;
  }
  const [variable, from, to] = range(args[1]);
  return `defint(${body},${variable},${from},${to})`;
}

/** Reads the variable and limits of an integral or sum. */
function range(node: MathJsonExpression): string[] {
  const parts = (
    Array.isArray(node) ? node.slice(1) : []
  ) as MathJsonExpression[];
  if (parts.length !== 3) {
    throw new CannotSolve('The limits could not be read.');
  }
  return parts.map(convert);
}

function isIndefiniteIntegral(node: MathJsonExpression): boolean {
  return (
    Array.isArray(node) && node[0] === 'Integrate' && !Array.isArray(node[2])
  );
}

/**
 * Joins mixed numbers among things that are written next to each other: "2 1/2 x" is two
 * and a half times x. An improper fraction, as in "2 3/2", is a factor of its own.
 */
export function joinMixedNumbers(
  args: MathJsonExpression[],
): MathJsonExpression[] {
  const joined: MathJsonExpression[] = [];
  for (const arg of args) {
    const previous = joined[joined.length - 1];
    if (isWholeNumber(previous) && isProperFraction(arg)) {
      joined[joined.length - 1] = ['Add', previous, arg];
    } else if (
      Array.isArray(previous) &&
      previous[0] === 'Negate' &&
      isWholeNumber(previous[1]) &&
      isProperFraction(arg)
    ) {
      // -2 1/2 is -(2 + 1/2).
      joined[joined.length - 1] = ['Negate', ['Add', previous[1], arg]];
    } else {
      joined.push(arg);
    }
  }
  return joined;
}

function isWholeNumber(node: unknown): node is number {
  return Number.isInteger(node) && (node as number) > 0;
}

function isProperFraction(node: MathJsonExpression): boolean {
  if (!Array.isArray(node) || node[0] !== 'Divide') {
    return false;
  }
  const [, top, bottom] = node as unknown[];
  return isWholeNumber(top) && isWholeNumber(bottom) && top < bottom;
}
