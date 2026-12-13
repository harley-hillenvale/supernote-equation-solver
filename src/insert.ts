import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Rect,
} from 'sn-plugin-lib';
import {writeText} from './handwriting';
import {unwrap, type LassoCapture} from './lasso';
import {nativeRecognizer, pluginDir} from './recognizer';

const PRESSURE = 2000; // Of 4096.
const MIN_HEIGHT = 40;
const MAX_HEIGHT = 120;
const LASSO_REMOVE = 2;
const TOLERANCE = 3;

/** Where an answer goes: its top left corner and the height of its digits, in page pixels. */
export interface Spot {
  left: number;
  top: number;
  height: number;
}

/** Picks spots for a number of lines below the selection, or above it if there is no room. */
export function findSpots(
  {rect, pageSize}: Pick<LassoCapture, 'rect' | 'pageSize'>,
  lines: number,
): Spot[] {
  const height = Math.round(
    Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, (rect.bottom - rect.top) * 0.5)),
  );
  const lineHeight = height * 2;
  const total = lines * lineHeight;
  const fitsBelow = rect.bottom + height + total <= pageSize.height;
  const first = fitsBelow
    ? rect.bottom + height
    : Math.max(0, rect.top - total);
  return Array.from({length: lines}, (_, i) => ({
    left: Math.round(rect.left),
    top: Math.round(first + i * lineHeight),
    height,
  }));
}

/** Saves the open note, so that the file functions below see its current state. */
export async function saveNote(): Promise<void> {
  unwrap(await PluginNoteAPI.saveCurrentNote(), 'Saving the note');
}

/** Writes the text as pen strokes, with the pen that was used for the equation. */
export async function insertAsStrokes(
  text: string,
  spot: Spot,
  target: LassoCapture,
): Promise<void> {
  const written = writeText(text, spot.height);
  // Shrink long answers to what is left of the page's width.
  const room = target.pageSize.width - spot.left - spot.height / 2;
  const {strokes} =
    written.width > room
      ? writeText(text, (spot.height * room) / written.width)
      : written;

  const before = await countElements(target, Element.TYPE_STROKE);
  const elements: Element[] = [];
  try {
    for (const stroke of strokes) {
      const points = stroke.map(p => ({
        x: Math.round(spot.left + p.x),
        y: Math.round(spot.top + p.y),
      }));
      const element = await createElement(Element.TYPE_STROKE, target);
      elements.push(element);
      element.thickness = target.pen.thickness;
      element.stroke!.penType = target.pen.type;
      element.stroke!.penColor = target.pen.color;
      const last = points.length - 1;
      const accepted = await Promise.all([
        element.stroke!.points.setRange(0, last, points),
        element.stroke!.pressures.setRange(
          0,
          last,
          points.map(() => PRESSURE),
        ),
      ]);
      if (accepted.includes(false)) {
        throw new Error('Setting the points of a stroke failed');
      }
    }
    await insertElements(elements, target);
  } finally {
    recycle(elements);
  }
  const added = (await countElements(target, Element.TYPE_STROKE)) - before;
  if (added !== strokes.length) {
    throw new Error(`Only ${added} of ${strokes.length} strokes were added`);
  }
}

/** Inserts a picture of the text as a page element that has its position set. */
export async function insertAsElement(
  text: string,
  spot: Spot,
  target: LassoCapture,
): Promise<void> {
  const {path, rect} = await drawPicture(text, spot, 'element');
  const before = await countElements(target, Element.TYPE_PICTURE);
  const element = await createElement(Element.TYPE_PICTURE, target);
  try {
    element.picture = {picturePath: path, rect};
    await insertElements([element], target);
  } finally {
    recycle([element]);
  }
  const after = await countElements(target, Element.TYPE_PICTURE);
  if (after !== before + 1) {
    throw new Error('The picture was accepted but not added');
  }
  await checkPosition(rect, target);
}

/** Inserts a picture where the note app puts it, then moves it by its selection. */
export async function insertAndMove(
  text: string,
  spot: Spot,
  target: LassoCapture,
): Promise<void> {
  const {path, rect} = await drawPicture(text, spot, 'move');
  unwrap(await PluginNoteAPI.insertImage(path), 'Inserting the image');

  const selected = unwrap<Element[]>(
    await PluginCommAPI.getLassoElements(),
    'Reading what is selected',
  );
  const types = selected.map(e => e.type);
  recycle(selected);
  // Moving anything else would change the user's own writing.
  if (types.length !== 1 || types[0] !== Element.TYPE_PICTURE) {
    throw new Error(
      `The new image is not selected (selected types: ${
        types.join(', ') || 'none'
      })`,
    );
  }
  unwrap(await PluginCommAPI.resizeLassoRect(rect), 'Moving the image');
  await PluginCommAPI.setLassoBoxState(LASSO_REMOVE);
  await saveNote();
  await checkPosition(rect, target);
}

async function drawPicture(text: string, spot: Spot, name: string) {
  const path = `${await pluginDir()}/answer-${name}.png`;
  // The text size that gives digits of this height in Android's default font.
  const size = await nativeRecognizer().renderText(
    text,
    spot.height / 0.71,
    path,
  );
  const rect: Rect = {
    left: spot.left,
    top: spot.top,
    right: spot.left + size.width,
    bottom: spot.top + size.height,
  };
  return {path, rect};
}

async function createElement(
  type: number,
  target: LassoCapture,
): Promise<Element> {
  const element = unwrap<Element>(
    await PluginCommAPI.createElement(type),
    'Creating an element',
  );
  element.pageNum = target.page;
  element.layerNum = target.layer;
  return element;
}

async function insertElements(elements: Element[], target: LassoCapture) {
  unwrap(
    await PluginFileAPI.insertElements(target.notePath, target.page, elements),
    'Inserting into the page',
  );
}

async function readPage(target: LassoCapture): Promise<Element[]> {
  return unwrap<Element[]>(
    await PluginFileAPI.getElements(target.page, target.notePath),
    'Reading the page',
  );
}

async function countElements(target: LassoCapture, type: number) {
  const elements = await readPage(target);
  recycle(elements);
  return elements.filter(e => e.type === type).length;
}

/** The note app can report success without putting a picture where it was asked to. */
async function checkPosition(wanted: Rect, target: LassoCapture) {
  const elements = await readPage(target);
  recycle(elements);
  const rects = elements.flatMap(e => e.picture?.rect ?? []);
  const sides = ['left', 'top', 'right', 'bottom'] as const;
  if (
    !rects.some(r => sides.every(s => Math.abs(r[s] - wanted[s]) <= TOLERANCE))
  ) {
    const describe = (r: Rect) => sides.map(s => Math.round(r[s])).join(' ');
    throw new Error(
      `Wrong position: wanted ${describe(wanted)}, page has ${
        rects.map(describe).join(' / ') || 'no pictures'
      }`,
    );
  }
}

// Point data lives in a native cache until it is released.
function recycle(elements: Element[]) {
  elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
}
