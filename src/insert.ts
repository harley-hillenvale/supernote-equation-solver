import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
} from 'sn-plugin-lib';
import type {Answer} from './answer';
import {boundsOf, typicalHeight} from './bounds';
import {unwrap, type LassoCapture} from './lasso';
import {drawLines, drawMath, type Drawing} from './mathLayout';

const PRESSURE = 2000; // Of 4096.
const MIN_DIGIT = 30;
const MAX_DIGIT = 150;
const CHECKS = 4;
const CHECK_INTERVAL_MS = 300;
// Less than the smallest gap between an equation and its answer.
const SELECTION_MARGIN = 8;
const REMOVE_LASSO = 2;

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

export function digitHeight(strokes: Point[][]): number {
  return clamp(typicalHeight(strokes), MIN_DIGIT, MAX_DIGIT);
}

/**
 * Adds strokes to the note, with the pen and on the layer of the equation, and
 * selects them. Supernote cannot undo strokes added by a plugin, but selected
 * ones can be deleted or moved right away.
 */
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
      await selectOnly(strokes, target);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, CHECK_INTERVAL_MS));
  }
  throw new Error(
    'The answer may be incomplete. Please look at the note before trying again.',
  );
}

/** Selects the strokes, or nothing if that would also select something else. */
async function selectOnly(
  strokes: Point[][],
  {pageSize}: LassoCapture,
): Promise<void> {
  // The answer is already in the note, so a failure here is not worth reporting.
  try {
    const {left, top, right, bottom} = boundsOf(strokes);
    const lassoed = await PluginCommAPI.lassoElements({
      left: Math.max(0, Math.floor(left) - SELECTION_MARGIN),
      top: Math.max(0, Math.floor(top) - SELECTION_MARGIN),
      right: Math.min(pageSize.width, Math.ceil(right) + SELECTION_MARGIN),
      bottom: Math.min(pageSize.height, Math.ceil(bottom) + SELECTION_MARGIN),
    });
    if (!lassoed?.success) {
      return;
    }
    if ((await countSelected()) !== strokes.length) {
      await PluginCommAPI.setLassoBoxState(REMOVE_LASSO);
    }
  } catch (e) {
    console.warn('Selecting the answer failed', e);
  }
}

/** Returns the number of selected elements, or null if it cannot be read. */
async function countSelected(): Promise<number | null> {
  try {
    const elements = unwrap<Element[]>(
      await PluginCommAPI.getLassoElements(),
      'Reading the selection',
    );
    recycle(elements);
    return elements.length;
  } catch {
    return null;
  }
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

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}
