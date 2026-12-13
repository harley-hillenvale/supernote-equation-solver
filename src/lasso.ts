import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  type Point,
  type Rect,
} from 'sn-plugin-lib';
import {ensurePermission, FILE_READ} from './permissions';

export interface LassoCapture {
  notePath: string;
  page: number;
  pageSize: {width: number; height: number};
  rect: Rect;
  strokes: Point[][];
  /** The layer and pen of the first selected stroke, so an answer can match them. */
  layer: number;
  pen: Pen;
}

export interface Pen {
  type: number;
  color: number;
  thickness: number;
}

/** Returns the result of an SDK call, or throws with the SDK's error message. */
export function unwrap<T>(response: unknown, action: string): T {
  const r = response as {
    success?: boolean;
    result?: T;
    error?: {code?: number; message?: string};
  } | null;
  if (!r?.success || r.result == null) {
    throw new Error(
      `${action} failed: ${r?.error?.message ?? 'no details'} (${
        r?.error?.code ?? '?'
      })`,
    );
  }
  return r.result;
}

/** Reads the lassoed handwriting. Points are page pixels, in writing order. */
export async function captureLasso(): Promise<LassoCapture> {
  await ensurePermission(
    FILE_READ,
    'Equation Solver needs this to read the handwriting you select.',
  );

  const notePath = unwrap<string>(
    await PluginCommAPI.getCurrentFilePath(),
    'Reading the note path',
  );
  const page = unwrap<number>(
    await PluginCommAPI.getCurrentPageNum(),
    'Reading the page number',
  );
  const pageSize = unwrap<{width: number; height: number}>(
    await PluginFileAPI.getPageSize(notePath, page),
    'Reading the page size',
  );
  const rect = unwrap<Rect>(
    await PluginCommAPI.getLassoRect(),
    'Reading the selection area',
  );
  const elements = unwrap<Element[]>(
    await PluginCommAPI.getLassoElements(),
    'Reading the selection',
  );

  try {
    const strokes: Point[][] = [];
    let layer = 0;
    let pen: Pen = {type: 10, color: 0, thickness: 400};
    for (const element of elements) {
      if (element.type !== Element.TYPE_STROKE || !element.stroke) {
        continue;
      }
      const count = await element.stroke.points.size();
      if (count > 0) {
        if (strokes.length === 0) {
          layer = Math.max(0, element.layerNum);
          pen = {
            type: element.stroke.penType,
            color: element.stroke.penColor,
            thickness: element.thickness,
          };
        }
        strokes.push(await element.stroke.points.getRange(0, count));
      }
    }
    return {notePath, page, pageSize, rect, strokes, layer, pen};
  } finally {
    // Point data lives in a native cache until it is released.
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}
