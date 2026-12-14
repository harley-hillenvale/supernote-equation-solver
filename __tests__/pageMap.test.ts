import type {Element, Point} from 'sn-plugin-lib';
import {mapPage} from '../src/pageMap';

jest.mock('sn-plugin-lib', () => ({}));

const size = {width: 1000, height: 1000};
const equation = {left: 100, top: 100, right: 200, bottom: 150};
const at = (x: number, y: number) => ({
  left: x - 5,
  top: y - 5,
  right: x + 5,
  bottom: y + 5,
});
const map = (element: object) => mapPage([element as Element], size, equation);
const stroke = (points: Point[]) => ({
  stroke: {
    points: {size: async () => points.length, getRange: async () => points},
  },
});

test.each([
  [
    'a stroke',
    stroke([
      {x: 400, y: 500},
      {x: 600, y: 500},
    ]),
  ],
  ['a dot', stroke([{x: 500, y: 500}])],
  ['a text box', {textBox: {textRect: at(500, 500)}}],
  ['a picture', {picture: {rect: at(500, 500)}}],
  ['a title', {title: {X: 495, Y: 495, width: 10, height: 10}}],
  ['a link', {link: {X: 495, Y: 495, width: 10, height: 10}}],
  [
    'a star',
    {
      fiveStar: {
        points: [
          {x: 500, y: 400},
          {x: 500, y: 600},
        ],
      },
    },
  ],
  [
    'the closing side of a polygon',
    {
      geometry: {
        points: [
          {x: 500, y: 400},
          {x: 800, y: 500},
          {x: 500, y: 600},
        ],
        ellipseCenterPoint: null,
      },
    },
  ],
  [
    'a turned ellipse',
    {
      geometry: {
        points: [],
        ellipseCenterPoint: {x: 500, y: 300},
        ellipseMajorAxisRadius: 200,
        ellipseMinorAxisRadius: 50,
        ellipseAngle: Math.PI / 2,
      },
    },
  ],
])('keeps clear of %s', async (_, element) => {
  const page = await map(element);
  expect(page.isFree(at(500, 500), 0)).toBe(false);
  expect(page.isFree(at(500, 900), 0)).toBe(true);
  expect(page.isFree(at(100, 500), 0)).toBe(true);
});

test('keeps a distance', async () => {
  const page = await map(stroke([{x: 500, y: 500}]));
  expect(page.isFree(at(530, 500), 10)).toBe(true);
  expect(page.isFree(at(530, 500), 30)).toBe(false);
});

test('ignores a picture that the equation is written on', async () => {
  const rect = {left: 0, top: 0, right: 1000, bottom: 1000};
  const page = await map({picture: {rect}});
  expect(page.isFree(at(500, 500), 10)).toBe(true);
});

test('is not free outside the page', async () => {
  const page = await map(stroke([]));
  expect(page.isFree(at(2, 500), 0)).toBe(false);
  expect(page.isFree(at(500, 998), 0)).toBe(false);
  expect(page.isFree(at(5, 995), 10)).toBe(true);
});
