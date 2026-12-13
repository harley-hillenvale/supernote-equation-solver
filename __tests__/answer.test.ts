import {describeAnswer} from '../src/answer';
import {drawLines, drawMath} from '../src/mathLayout';
import {simplifyLatex} from '../src/recognizer';
import {solve} from '../src/solver';

jest.mock('sn-plugin-lib', () => ({}));

const answer = (latex: string) => describeAnswer(solve(latex), latex);

test.each([
  ['x^2-2=0', ['x=\\sqrt{2}', 'x=-\\sqrt{2}'], '1.41421, -1.41421', false],
  ['2x+5=13', ['x=4'], null, false],
  ['\\frac{3}{4}+\\frac{5}{6}', ['=\\frac{19}{12}'], '1.58333', true],
  ['12\\times 7-3=', ['81'], null, true],
  ['\\int x^2 dx', ['=\\frac{x^{3}}{3}+C'], null, true],
  ['0.1+0.2', ['=0.3'], null, true],
  ['e^x=5', ['x=\\ln\\left(5\\right)'], '1.60944', false],
  ['\\sin(2x)=1', ['x=\\frac{\\pi}{4}+n \\pi'], null, false],
  ['x^2+1=0', ['\\text{No real solution}'], null, false],
])('describes the answer to %s', (latex, lines, decimals, continues) => {
  expect(answer(latex)).toMatchObject({lines, decimals, continues});
});

test('gives numerical solutions as decimals', () => {
  expect(answer('\\sin(x)+x=1')).toEqual({
    lines: ['x\\approx0.510973'],
    decimals: null,
    note: 'Found numerically. There may be other solutions.',
    continues: false,
  });
});

test.each([
  ['2^{100}', '\\approx1.26765\\times10^{30}'],
  ['2^{-40}\\cdot 1.5', '\\approx1.36424\\times10^{-12}'],
  ['2^{30}', '=1073741824'],
])('keeps %s short', (latex, line) => {
  expect(answer(latex).lines).toEqual([line]);
});

test('explains the n in periodic solutions', () => {
  expect(answer('\\sin(x)=\\frac{1}{2}').note).toBe('n is any whole number.');
});

test.each([
  '{x^{2}}-9=0',
  '\\int_{0}^{1}\\frac{x^{2}+1}{\\sqrt[3]{x}}\\,dx',
  '\\lim_{x\\to 0}\\frac{\\sin x}{x}',
  '\\sum_{n=1}^{10}n^2',
  '\\left|\\frac{x}{2}\\right|=3',
  'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}',
])('draws %s inside its own size', latex => {
  const {strokes, width, height} = drawMath(latex, 50);
  expect(strokes.length).toBeGreaterThan(0);
  for (const {x, y} of strokes.flat()) {
    expect(x).toBeGreaterThanOrEqual(-0.01);
    expect(y).toBeGreaterThanOrEqual(-0.01);
    expect(x).toBeLessThanOrEqual(width + 0.01);
    expect(y).toBeLessThanOrEqual(height + 0.01);
  }
});

test.each(['', '\\frac{1}', '{x', 'x}', '\\unknown', '漢', '\\left(x'])(
  'refuses to draw %p',
  latex => {
    expect(() => drawMath(latex, 50)).toThrow();
  },
);

test('stacks lines without overlap', () => {
  const one = drawMath('x=\\frac{1}{2}', 50);
  expect(
    drawLines(['x=\\frac{1}{2}', 'x=\\frac{1}{2}'], 50).height,
  ).toBeGreaterThan(2 * one.height);
});

test.each([
  ['{x^{2}}-9=0', 'x^2-9=0'],
  ['2+{y_{1}}', '2+y_1'],
  ['{x+1}^{2}', '{x+1}^2'],
  ['\\frac{1}{2}x^{10}', '\\frac{1}{2}x^{10}'],
  ['\\sqrt{x^{2}}', '\\sqrt{x^2}'],
])('simplifies %s', (latex, expected) => {
  expect(simplifyLatex(latex)).toBe(expected);
});
