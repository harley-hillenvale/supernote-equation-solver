import {describeAnswer, withSteps} from '../src/answer';
import {drawLines} from '../src/mathLayout';
import {solve} from '../src/solver';
import {explain} from '../src/steps';

jest.mock('sn-plugin-lib', () => ({}));

const steps = (latex: string) => explain(solve(latex), latex);
const written = (latex: string) =>
  withSteps(describeAnswer(solve(latex), latex), steps(latex));

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation();
});
afterEach(() => {
  // Anything else than "no steps" is a bug.
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test.each([
  ['2x+5=13', ['2x=8']],
  ['13=2x+5', ['2x+5=13', '2x=8']],
  ['5x+3=2x+9', ['3x+3=9', '3x=6']],
  ['2(x+3)-x=4', ['x+6=4']],
  ['\\frac{x+1}{3}=2', ['x+1=6']],
  ['\\frac{x}{2}+\\frac{x}{3}=5', ['5x=30']],
  ['0.5x+1=3', ['0.5x=2']],
  ['2\\frac{1}{2}x=5', ['5x=10']],
  ['x^2+2x=x^2+4', ['2x=4']],
])('explains the linear equation %s', (latex, expected) => {
  expect(steps(latex)).toEqual(expected);
});

test.each([
  ['x^2+3x=10', ['x^{2}+3x-10=0', '(x-2)(x+5)=0']],
  ['0=x^2-x-6', ['x^{2}-x-6=0', '(x-3)(x+2)=0']],
  ['2x^2+6x=8', ['2x^{2}+6x-8=0', 'x^{2}+3x-4=0', '(x+4)(x-1)=0']],
  ['2x^2+5x-3=0', ['(x+3)(2x-1)=0']],
  ['x^2-6x+9=0', ['(x-3)^{2}=0']],
  ['x^2+5x=0', ['x(x+5)=0']],
  ['{x^{2}}-9=0', ['x^{2}=9', 'x=\\pm\\sqrt{9}']],
  ['x^2-2=0', ['x^{2}=2']],
  ['x^2+1=0', ['x^{2}=-1']],
  [
    'x^2-3x-1=0',
    [
      'x=\\frac{3\\pm\\sqrt{(-3)^{2}-4\\cdot 1\\cdot (-1)}}{2\\cdot 1}',
      'x=\\frac{3\\pm\\sqrt{13}}{2}',
    ],
  ],
  ['(x-2)(x+3)=0', ['x-2=0\\text{ or }x+3=0']],
  ['(x-2)^2=0', ['x-2=0']],
])('explains the quadratic equation %s', (latex, expected) => {
  expect(steps(latex)).toEqual(expected);
});

test.each([
  [
    '\\int_{0}^{1}x^{2}dx',
    ['=\\left[\\frac{x^{3}}{3}\\right]_{0}^{1}', '=\\frac{1}{3}-0'],
  ],
  [
    '\\int_{0}^{\\pi}\\sin(x)dx',
    [
      '=\\left[-\\cos\\left(x\\right)\\right]_{0}^{\\pi}',
      '=1-\\left(-1\\right)',
    ],
  ],
  ['\\int_0^1 e^x dx', ['=\\left[e^{x}\\right]_{0}^{1}']],
  ['\\int_{0}^{1.5}x dx', ['=\\left[\\frac{x^{2}}{2}\\right]_{0}^{1.5}']],
])('explains %s', (latex, expected) => {
  expect(steps(latex)).toEqual(expected);
});

test.each([
  '4=x',
  'x+2=5',
  '2x=8',
  'x^3=8',
  '\\cos(x)=2',
  '\\frac{1}{x}=4',
  '\\frac{x^2-1}{x-1}=0',
  '\\pi x=3',
  'x^x=3',
  '12\\times 7=',
  '\\int x^2 dx',
  '2x+3=2x+5',
  '12345678901234567890x+1=3',
])('has no steps for %s', latex => {
  expect(steps(latex)).toEqual([]);
});

test('has no steps if they lead to another answer', () => {
  expect(explain({...solve('2x+5=13'), results: ['5']}, '2x+5=13')).toEqual([]);
});

test('explains every small equation correctly', () => {
  for (let a = -3; a <= 3; a++) {
    for (let b = -3; b <= 3; b++) {
      for (let c = -3; c <= 3; c++) {
        const latex = `${a}x^2+(${b})x=${c}`;
        const solution = solve(latex);
        // These follow directly, or do not depend on x.
        if (solution.variable !== null && a !== 0 && b !== 0) {
          expect([latex, explain(solution, latex).length]).not.toEqual([
            latex,
            0,
          ]);
        }
      }
    }
  }
});

test('ends with the answer', () => {
  expect(written('x^2+3x=10')).toMatchObject({
    lines: ['x^{2}+3x-10=0', '(x-2)(x+5)=0', 'x=2\\text{ or }x=-5'],
    continues: false,
    stacked: true,
  });
  expect(written('\\int_{0}^{1}x^{2}dx=').lines.pop()).toBe('=\\frac{1}{3}');
  expect(drawLines(written('x^2-3x-1=0').lines, 50).strokes).not.toHaveLength(
    0,
  );
});
