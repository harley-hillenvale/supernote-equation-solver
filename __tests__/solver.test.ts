import {CannotSolve, solve} from '../src/solver';

test.each([
  // TexTeller's exact output for the first two handwritten equations.
  ['{x^{2}}-9=0', ['3', '-3']],
  ['2x+5=13', ['4']],
  ['x^3-6x^2+11x-6=0', ['3', '2', '1']],
  ['\\sqrt{x+1}=3', ['8']],
  ['\\frac{1}{x}=4', ['1/4']],
  ['|x-2|=3', ['5', '-1']],
  ['3y-6=0', ['2']],
  ['2\\frac{1}{2}x=5', ['2']],
  ['-2\\frac{1}{2}x=5', ['-2']],
  ['2\\frac{1}{2}(x+1)=5', ['1']],
  ['2\\frac{3}{2}x=6', ['2']],
  ['x+1=2\\frac{1}{2}', ['3/2']],
  ['x^2-2=0', ['2^(1/2)', '-2^(1/2)']],
  ['\\frac{x^2-1}{x-1}=0', ['-1']],
  ['\\cos(x)=2', ['No real solution']],
  ['x+2=5', ['3']],
])('solves %s', (latex, expected) => {
  expect(solve(latex).results.sort()).toEqual([...expected].sort());
});

test.each([
  ['12\\times 7-3=', '81'],
  ['12 \\times 7 - 3', '81'],
  ['\\frac{3}{4}+\\frac{5}{6}', '19/12'],
  ['2\\frac{1}{2}', '5/2'],
  ['-2\\frac{1}{2}', '-5/2'],
  ['3-2\\frac{1}{2}', '1/2'],
  ['3\\cdot 2\\frac{1}{2}', '15/2'],
  ['2\\cdot 3\\div 4', '3/2'],
  ['5!', '120'],
  ['\\sqrt[3]{27}', '3'],
  ['\\log_{2}8', '3'],
  ['\\log 100', '2'],
  ['\\sin(\\frac{\\pi}{6})', '1/2'],
  ['\\int_{0}^{1}x^{2}dx', '1/3'],
  ['\\lim_{x\\to 0}\\frac{\\sin x}{x}', '1'],
  ['\\sum_{n=1}^{10}n', '55'],
  ['\\sqrt{2}', '2^(1/2)'],
  ['\\int_{1}^{2}\\frac{1}{x}dx', 'log(2)'],
  ['\\int_{0}^{\\pi}\\sin(x)dx', '2'],
  ['2(x+3)-x', '6+x'],
])('evaluates %s', (latex, expected) => {
  expect(solve(latex).results).toEqual([expected]);
});

test.each([
  ['x^x=3', [1.825455]],
  ['2^x=x+3', [-2.8625, 2.444908]],
  ['\\cos(x)=x', [0.739085]],
])('solves %s numerically', (latex, expected) => {
  const roots = solve(latex).results.map(Number);
  expect(roots).toHaveLength(expected.length);
  roots.forEach((root, i) => expect(root).toBeCloseTo(expected[i], 5));
});

test('adds the constant to an indefinite integral', () => {
  expect(solve('\\int x^2 \\, dx').results).toEqual(['(1/3)*x^3+C']);
});

test('differentiates', () => {
  expect(solve('\\frac{d}{dx}(x^3+2x)').results).toEqual(['2+3*x^2']);
});

test('gives every solution of a periodic equation', () => {
  expect(solve('\\sin(x)=\\frac{1}{2}').results).toEqual([
    '(1/6)*pi+2*n*pi',
    '(5/6)*pi+2*n*pi',
  ]);
});

test.each([
  ['2x+3=2x+5', 'No solution'],
  ['x=x', 'Always true'],
  ['x^2+1=0', 'No real solution'],
])('reports the outcome of %s', (latex, expected) => {
  expect(solve(latex).results).toEqual([expected]);
});

test.each(['x+y=3', '\\sqrt{x}=-1', '', '2+', 'x\\pm 2', 'a=b=c'])(
  'refuses %p',
  latex => {
    expect(() => solve(latex)).toThrow(CannotSolve);
  },
);
