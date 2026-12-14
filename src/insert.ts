import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
  type Rect,
} from 'sn-plugin-lib';
import type {Answer} from './answer';
import {boundsOf, typicalHeight} from './bounds';
import {unwrap, type LassoCapture} from './lasso';
import {drawLines, drawMath, type Drawing} from './mathLayout';
import {mapPage, PageMap} from './pageMap';

const PRESSURE = 2000; // Of 4096.
const MIN_DIGIT = 30;
const MAX_DIGIT = 150;
// More than SELECTION_MARGIN, so that selecting the answer selects nothing else.
const MIN_CLEARANCE = 9;
const CHECKS = 4;
const CHECK_INTERVAL_MS = 300;
// Less than the smallest gap between an equation and its answer.
const SELECTION_MARGIN = 8;
const REMOVE_LASSO = 2;
// Sizes to try if there is no space for the answer, relative to the handwriting.
const SIZES = [1, 0.8, 0.6];

/**
 * The answer as pen strokes in page pixels, where the page is still free: after the
 * equation, below it, next to it, above it, or else as close as possible. Returns null
 * if there is no space.
 */
export function placeAnswer(
  answer: Answer,
  {strokes, pageSize}: Pick<LassoCapture, 'strokes' | 'pageSize'>,
  page: PageMap,
): Point[][] | null {
  for (const size of SIZES) {
    const placed = placeAtSize(
      answer,
      boundsOf(strokes),
      digitHeight(strokes) * size,
      pageSize,
      page,
    );
    if (placed) {
      return placed;
    }
  }
  return null;
}

function placeAtSize(
  answer: Answer,
  equation: Rect,
  digit: number,
  pageSize: {width: number; height: number},
  page: PageMap,
): Point[][] | null {
  const margin = digit / 2;
  const clearance = Math.max(MIN_CLEARANCE, digit / 5);
  const middle = (equation.top + equation.bottom) / 2;
  const isFree = ({width, height}: Drawing, left: number, top: number) =>
    page.isFree(
      {left, top, right: left + width, bottom: top + height},
      clearance,
    );

  if (answer.continues) {
    const drawing = drawMath(answer.lines[0], digit);
    const left = equation.right + margin;
    const top = middle - drawing.middle;
    if (
      left + drawing.width + margin <= pageSize.width &&
      isFree(drawing, left, top)
    ) {
      return moveTo(drawing, left, top);
    }
  }

  // Solutions go next to each other, or else below each other.
  const drawings = answer.stacked
    ? []
    : [drawMath(answer.lines.join('\\text{ or }'), digit)];
  if (answer.stacked || answer.lines.length > 1) {
    drawings.push(drawLines(answer.lines, digit));
  }
  const maxWidth = pageSize.width - 2 * margin;
  const maxHeight = pageSize.height - 2 * margin;
  const fitting = drawings.filter(
    ({width, height}) => width <= maxWidth && height <= maxHeight,
  );
  if (fitting.length === 0) {
    // Too large for any page: make it smaller.
    const {width, height} = drawings[drawings.length - 1];
    const fit = Math.min(maxWidth / width, maxHeight / height);
    fitting.push(drawLines(answer.lines, digit * fit));
  }

  const spots: ((drawing: Drawing) => [left: number, top: number])[] = [
    () => [equation.left, equation.bottom + digit],
    drawing => [equation.right + digit, middle - drawing.middle],
    drawing => [equation.left, equation.top - digit - drawing.height],
  ];
  for (const spot of spots) {
    for (const drawing of fitting) {
      const [left, top] = spot(drawing);
      if (
        left + drawing.width <= pageSize.width &&
        isFree(drawing, left, top)
      ) {
        return moveTo(drawing, left, top);
      }
    }
  }

  let best: {drawing: Drawing; left: number; top: number} | null = null;
  let bestDistance = Infinity;
  const step = digit / 4;
  for (const drawing of fitting) {
    const lastLeft = pageSize.width - margin - drawing.width;
    const lastTop = pageSize.height - margin - drawing.height;
    for (let top = margin; top <= lastTop + 0.01; top += step) {
      for (let left = margin; left <= lastLeft + 0.01; left += step) {
        const distance = Math.hypot(
          Math.max(
            0,
            equation.left - left - drawing.width,
            left - equation.right,
          ),
          Math.max(
            0,
            equation.top - top - drawing.height,
            top - equation.bottom,
          ),
        );
        if (distance < bestDistance && isFree(drawing, left, top)) {
          best = {drawing, left, top};
          bestDistance = distance;
        }
      }
    }
  }
  return best && moveTo(best.drawing, best.left, best.top);
}

export function digitHeight(strokes: Point[][]): number {
  return clamp(typicalHeight(strokes), MIN_DIGIT, MAX_DIGIT);
}

/**
 * Adds the answer to the note, with the pen and on the layer of the equation, and
 * selects it. Supernote cannot undo strokes added by a plugin, but selected
 * ones can be deleted or moved right away.
 */
export async function insertAnswer(
  answer: Answer,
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
  const existing = await readPage(target);
  const before = countStrokes(existing);
  let strokes: Point[][] | null;
  try {
    const map = await mapPage(
      existing,
      target.pageSize,
      boundsOf(target.strokes),
    );
    strokes = placeAnswer(answer, target, map);
  } finally {
    recycle(existing);
  }
  if (!strokes) {
    throw new Error(
      answer.stacked
        ? 'There is no free space for the steps on this page. The answer alone may still fit.'
        : 'There is no free space for the answer on this page.',
    );
  }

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
    const current = await readPage(target);
    recycle(current);
    if (countStrokes(current) >= before + strokes.length) {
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

async function readPage(target: LassoCapture): Promise<Element[]> {
  return unwrap<Element[]>(
    await PluginFileAPI.getElements(target.page, target.notePath),
    'Reading the page',
  );
}

function countStrokes(elements: Element[]): number {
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
