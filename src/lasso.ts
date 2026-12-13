import {
  Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginManager,
  type Point,
  type Rect,
} from 'sn-plugin-lib';

const FILE_READ = 'plugin.permission.FILE:READ';

export interface LassoCapture {
  notePath: string;
  page: number;
  pageSize: {width: number; height: number};
  rect: Rect;
  strokes: Point[][];
}

/** Returns the result of an SDK call, or throws with the SDK's error message. */
function unwrap<T>(response: unknown, action: string): T {
  const r = response as {
    success?: boolean;
    result?: T;
    error?: {code?: number; message?: string};
  } | null;
  if (!r?.success || r.result == null) {
    throw new Error(
      `${action} failed: ${r?.error?.message ?? 'no details'} (${r?.error?.code ?? '?'})`,
    );
  }
  return r.result;
}

async function ensureReadPermission(): Promise<void> {
  if ((await PluginManager.hasPermission(FILE_READ)) === 1) {
    return;
  }
  // 1 = allowed this time, 2 = always allowed.
  const answer = await PluginManager.requestPermission(
    FILE_READ,
    'Equation Solver needs this to read the handwriting you select.',
  );
  if (answer !== 1 && answer !== 2) {
    throw new Error('Permission to read the selection was not granted.');
  }
}

/** Reads the lassoed handwriting. Points are page pixels, in writing order. */
export async function captureLasso(): Promise<LassoCapture> {
  await ensureReadPermission();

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
    for (const element of elements) {
      if (element.type !== Element.TYPE_STROKE || !element.stroke) {
        continue;
      }
      const count = await element.stroke.points.size();
      if (count > 0) {
        strokes.push(await element.stroke.points.getRange(0, count));
      }
    }
    return {notePath, page, pageSize, rect, strokes};
  } finally {
    // Point data lives in a native cache until it is released.
    elements.forEach(element => PluginCommAPI.recycleElement(element.uuid));
  }
}
