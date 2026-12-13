import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
} from 'sn-plugin-lib';
import type {Answer} from './answer';
import {unwrap, type LassoCapture} from './lasso';
import {drawLines, drawMath, type Drawing} from './mathLayout';

const PRESSURE = 2000; // Of 4096.
const MIN_DIGIT = 30;
const MAX_DIGIT = 150;
const CHECKS = 4;
const CHECK_INTERVAL_MS = 300;

/** The answer as pen strokes in page pixels: after the equation or below it. */
export function placeAnswer(
  answer: Answer,
  {strokes, pageSize}: Pick<LassoCapture, 'strokes' | 'pageSize'>,
): Point[][] {
  const bounds = boundsOf(strokes);
  const digit = digitHeight(strokes);
  const margin = digit / 2;

  if (answer.continues) {
    const drawing = drawMath(answer.lines[0], digit);
    const left = bounds.right + margin;
    if (left + drawing.width + margin <= pageSize.width) {
      const middle = (bounds.top + bounds.bottom) / 2;
      const top = clamp(
        middle - drawing.middle,
        0,
        pageSize.height - drawing.height,
      );
      return moveTo(drawing, left, top);
    }
  }

  let drawing = drawMath(answer.lines.join('\\text{ or }'), digit);
  if (bounds.left + drawing.width + margin > pageSize.width) {
    drawing = drawLines(answer.lines, digit);
  }
  // Still too wide or too tall: make it smaller.
  const fit = Math.min(
    1,
    (pageSize.width - 2 * margin) / drawing.width,
    (pageSize.height - 2 * margin) / drawing.height,
  );
  if (fit < 1) {
    drawing = drawLines(answer.lines, digit * fit);
  }
  const left = clamp(
    bounds.left,
    margin,
    pageSize.width - margin - drawing.width,
  );
  const below = bounds.bottom + digit;
  const top =
    below + drawing.height + margin <= pageSize.height
      ? below
      : Math.max(margin, bounds.top - digit - drawing.height);
  return moveTo(drawing, left, top);
}

/** Estimates how tall the user writes digits. Dashes are lower and brackets are taller. */
export function digitHeight(strokes: Point[][]): number {
  const heights = strokes
    .map(stroke => {
      const {top, bottom} = boundsOf([stroke]);
      return bottom - top;
    })
    .sort((a, b) => a - b);
  const typical = heights[Math.floor((heights.length - 1) * 0.8)];
  return clamp(typical, MIN_DIGIT, MAX_DIGIT);
}

/** Adds strokes to the note, with the pen and on the layer of the equation. */
export async function insertStrokes(
  strokes: Point[][],
  target: LassoCapture,
): Promise<void> {
  const path = unwrap(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
  const page = unwrap(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  if (path !== target.notePath || page !== target.page) {
    throw new Error(
      'Another page is open now. Please select the equation again.',
    );
  }

  // The file functions below work on the saved note.
  unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
  const before = await countStrokes(target);
  const elements: Element[] = [];
  try {
    for (const stroke of strokes) {
      elements.push(await createStroke(stroke, target));
    }
    unwrap(
      await PluginFileAPI.insertElements(
        target.notePath,
        target.page,
        elements,
      ),
      'Writing the answer',
    );
  } finally {
    recycle(elements);
  }
  unwrap(await PluginCommAPI.reloadFile(), 'Showing the answer');

  // Elements can be skipped without an error, and the page reads as before for a moment.
  for (let check = 0; check < CHECKS; check++) {
    if ((await countStrokes(target)) >= before + strokes.length) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
  throw new Error(
    'The answer may be incomplete. Please look at the note before trying again.',
  );
}

async function createStroke(
  stroke: Point[],
  target: LassoCapture,
): Promise<Element> {
  const points = stroke.map(p => ({x: Math.round(p.x), y: Math.round(p.y)}));
  const element = unwrap<Element>(
    await PluginCommAPI.createElement(Element.TYPE_STROKE),
    'Creating a stroke',
  );
  element.pageNum = target.page;
  element.layerNum = target.layer;
  element.thickness = target.pen.thickness;
  const data = element.stroke!;
  data.penType = target.pen.type;
  data.penColor = target.pen.color;
  const last = points.length - 1;
  const accepted = await Promise.all([
    data.points.setRange(0, last, points),
    data.pressures.setRange(
      0,
      last,
      points.map(() => PRESSURE),
    ),
  ]);
  if (accepted.includes(false)) {
    throw new Error('Creating a stroke failed.');
  }
  return element;
}

async function countStrokes(target: LassoCapture): Promise<number> {
  const elements = unwrap<Element[]>(
    await PluginFileAPI.getElements(target.page, target.notePath),
    'Reading the page',
  );
  recycle(elements);
  return elements.filter(e => e.type === Element.TYPE_STROKE).length;
}

// Point data lives in a native cache until it is released.
function recycle(elements: Element[]) {
  elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
}

function moveTo(drawing: Drawing, left: number, top: number): Point[][] {
  return drawing.strokes.map(stroke =>
    stroke.map(p => ({x: p.x + left, y: p.y + top})),
  );
}

function boundsOf(strokes: Point[][]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const {x, y} of strokes.flat()) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return {left, top, right, bottom};
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}
