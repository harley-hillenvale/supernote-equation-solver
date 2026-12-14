import nerdamer from 'nerdamer';
import {toNumber, type Solution} from './solver';

export interface Answer {
  /** LaTeX, one entry per solution. */
  lines: string[];
  /** Decimal values, if the exact answer is not already easy to judge. */
  decimals: string | null;
  /** Something to know about the answer. It is shown, but not written into the note. */
  note: string | null;
  /** True if it completes the written line, as in "12 × 7 =". */
  continues: boolean;
  /** True if the lines follow from each other, rather than being separate solutions. */
  stacked?: boolean;
}

const MAX_DIGITS = 15;

/** Someone who writes 0.5 does not want 1/2 back. */
export const wantsDecimals = (latex: string) => /\d\.\d/.test(latex);

/** Turns a solution into the answer to write. `latex` is what was solved. */
export function describeAnswer(
  {results, variable}: Solution,
  latex: string,
): Answer {
  if (/ /.test(results[0])) {
    // A sentence such as "No solution".
    return {
      lines: [`\\text{${results[0]}}`],
      decimals: null,
      note: null,
      continues: false,
    };
  }
  const isEquation = variable !== null;
  const asDecimals = wantsDecimals(latex);
  const values = results.map(valueOf);

  const lines = results.map((result, i) => {
    const value = values[i];
    if (/^-?\d+$/.test(result) && result.length > MAX_DIGITS) {
      return relation('\\approx') + shortenInteger(result);
    }
    if (value !== null && (asDecimals || isNumerical(result))) {
      const exact =
        Math.abs(Number(value.toPrecision(6)) - value) <=
        Math.abs(value) * 1e-12;
      return relation(exact ? '=' : '\\approx') + decimal(value);
    }
    return relation('=') + toLatex(result);
  });

  const addDecimals =
    !asDecimals &&
    !results.some(isNumerical) &&
    values.every(value => value !== null) &&
    values.some(value => !Number.isInteger(value));
  return {
    lines,
    decimals: addDecimals
      ? values.map(value => String(Number(value!.toPrecision(6)))).join(', ')
      : null,
    note: noteFor(),
    continues: !isEquation,
  };

  function relation(sign: string) {
    if (isEquation) {
      return variable + sign;
    }
    return sign === '=' && /[=]\s*$/.test(latex) ? '' : sign;
  }

  function noteFor() {
    if (isEquation && !asDecimals && results.some(isNumerical)) {
      return 'Found numerically. There may be other solutions.';
    }
    return isEquation && results.some(result => /\bn\b/.test(result))
      ? 'n is any whole number.'
      : null;
  }
}

/** The steps and then the answer, to write below the equation. */
export function withSteps(answer: Answer, steps: string[]): Answer {
  const last = answer.lines.join('\\text{ or }');
  return {
    ...answer,
    lines: [
      ...steps,
      // The answer to "12 × 7 =" has no sign of its own.
      answer.continues && !/^(=|\\approx)/.test(last) ? `=${last}` : last,
    ],
    continues: false,
    stacked: true,
  };
}

/** True for a decimal number, which nerdamer gives when it has no exact result. */
function isNumerical(result: string): boolean {
  return /\d\.\d/.test(result);
}

function valueOf(result: string): number | null {
  if (nerdamer(result).variables().length > 0) {
    return null;
  }
  const value = toNumber(result);
  return Number.isFinite(value) ? value : null;
}

/** Six significant digits, as LaTeX. */
function decimal(value: number): string {
  const [digits, exponent] = String(Number(value.toPrecision(6))).split('e');
  return exponent === undefined
    ? digits
    : `${digits}\\times10^{${Number(exponent)}}`;
}

/** Also works for integers that are too large for a number. */
function shortenInteger(integer: string): string {
  const sign = integer.startsWith('-') ? '-' : '';
  const digits = integer.replace('-', '');
  const start = Number(`${digits[0]}.${digits.slice(1, MAX_DIGITS)}`);
  return `${sign}${Number(start.toPrecision(6))}\\times10^{${
    digits.length - 1
  }}`;
}

export function toLatex(result: string): string {
  const constant = /\+C$/.test(result) ? '+C' : '';
  const expression = nerdamer(
    // Periodic solutions come out nested, such as -(-pi/2-2*n*pi)/2.
    /\bn\b/.test(result) ? `expand(${result})` : result.replace(/\+C$/, ''),
  ) as unknown as {
    toTeX(): string;
  };
  return (
    expression
      .toTeX()
      .replace(/\\mathrm\{log\}/g, '\\ln')
      // 2 · n · π is written 2nπ, but 2 · 3 and 2 · 1/2 need their dot.
      .replace(/ ?\\cdot (?=[a-zA-Z]|\\(?!d?frac))/g, ' ') + constant
  );
}
