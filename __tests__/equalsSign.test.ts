import type {Point} from 'sn-plugin-lib';
import {dropInventedResult, endsWithEqualsSign} from '../src/equalsSign';

const line = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  {x: x1, y: y1},
  {x: x2, y: y2},
];
const one = (x: number) => line(x, 0, x, 60);
const plus = (x: number) => [
  line(x, 30, x + 30, 31),
  line(x + 15, 15, x + 15, 45),
];
// As people write it: not quite level or equally long.
const equals = (x: number) => [
  line(x, 24, x + 34, 22),
  line(x + 3, 38, x + 32, 40),
];
const sum = [one(0), ...plus(20), one(70), ...equals(95)];

test('sees an equals sign at the end', () => {
  expect(endsWithEqualsSign(sum)).toBe(true);
  // The order of writing does not matter.
  expect(endsWithEqualsSign([...sum].reverse())).toBe(true);
});

test.each([
  ['a result after it', [...sum, one(150)]],
  ['a minus sign', [one(0), line(20, 30, 50, 30)]],
  [
    'a fraction',
    [one(20), line(0, 70, 40, 70), one(20).map(p => ({x: p.x, y: p.y + 80}))],
  ],
  [
    'two dashes in different places',
    [one(0), line(20, 30, 50, 30), line(70, 35, 100, 35)],
  ],
  ['only an equals sign', equals(0)],
])('is not fooled by %s', (_name, strokes) => {
  expect(endsWithEqualsSign(strokes)).toBe(false);
});

test.each([
  ['2+8=1', '2+8='],
  ['2+8=', '2+8='],
  ['2+8', '2+8='],
  ['\\sum_{n=1}^{10}n=55', '\\sum_{n=1}^{10}n='],
])('reads %s as %s', (latex, expected) => {
  expect(dropInventedResult(latex, sum)).toBe(expected);
});

test('keeps a result that was written', () => {
  expect(dropInventedResult('1+1=1', [...sum, one(150)])).toBe('1+1=1');
});
