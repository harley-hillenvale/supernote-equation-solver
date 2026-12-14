import {
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
} from 'sn-plugin-lib';
import type {Answer} from '../src/answer';
import {digitHeight, insertAnswer, placeAnswer} from '../src/insert';
import {PageMap} from '../src/pageMap';

jest.mock('sn-plugin-lib', () => ({
  Element: {TYPE_STROKE: 0},
  PluginCommAPI: {
    createElement: jest.fn(),
    recycleElement: jest.fn(),
    getCurrentFilePath: jest.fn(),
    getCurrentPageNum: jest.fn(),
    reloadFile: jest.fn(),
    lassoElements: jest.fn(),
    getLassoElements: jest.fn(),
    setLassoBoxState: jest.fn(),
  },
  PluginFileAPI: {insertElements: jest.fn(), getElements: jest.fn()},
  PluginNoteAPI: {saveCurrentNote: jest.fn()},
}));

const ok = (result: unknown) => ({success: true, result} as any);
const pageSize = {width: 1920, height: 2560};
const line = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  {x: x1, y: y1},
  {x: x2, y: y2},
];
// Like a handwritten "1-1": two digits of 60 pixels and a dash.
const equation = [
  line(500, 1400, 500, 1460),
  line(540, 1430, 580, 1430),
  line(620, 1400, 620, 1460),
];
const target = {
  notePath: '/n.note',
  page: 2,
  pageSize,
  strokes: equation,
  layer: 1,
  pen: {type: 16, color: 0, thickness: 300},
};
const below = {lines: ['x=4'], decimals: null, note: null, continues: false};
const beside = {lines: ['=4'], decimals: null, note: null, continues: true};

function bounds(strokes: Point[][]) {
  const xs = strokes.flat().map(p => p.x);
  const ys = strokes.flat().map(p => p.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

describe('placing the answer', () => {
  function pageWith(...lines: Point[][]) {
    const page = new PageMap(pageSize);
    lines.forEach(points => page.addLine(points));
    return page;
  }
  const place = (
    answer: Answer,
    strokes = equation,
    page = pageWith(...strokes),
  ) => placeAnswer(answer, {strokes, pageSize}, page)!;
  test('matches the height of the handwriting', () => {
    expect(digitHeight(equation)).toBe(60);
    const {top, bottom} = bounds(place(below));
    expect(bottom - top).toBeCloseTo(60);
  });

  test('puts the solution of an equation below it', () => {
    expect(bounds(place(below))).toMatchObject({
      left: 500,
      top: 1520,
    });
  });

  test('puts it next to the equation at the bottom of the page', () => {
    const low = equation.map(s => s.map(p => ({x: p.x, y: p.y + 1050})));
    const placed = bounds(place(below, low));
    expect(placed.left).toBe(680);
    expect(placed.bottom).toBeLessThan(pageSize.height);
  });

  test('continues the line of a calculation', () => {
    const placed = bounds(place(beside));
    expect(placed.left).toBeGreaterThan(620);
    expect(placed.top).toBeGreaterThan(1380);
    expect(placed.bottom).toBeLessThan(1480);
  });

  test('goes below if the line is full', () => {
    const right = equation.map(s => s.map(p => ({x: p.x + 1270, y: p.y})));
    const placed = bounds(place(beside, right));
    expect(placed.top).toBeGreaterThan(1460);
    expect(placed.right).toBeLessThan(pageSize.width);
  });

  test('keeps long answers on the page', () => {
    for (const lines of [
      ['x=12345678901234567890123456789012345678901234567890'],
      Array.from({length: 40}, (_, i) => `x=${i}`),
    ]) {
      const placed = bounds(place({...below, lines}));
      expect(placed.left).toBeGreaterThanOrEqual(0);
      expect(placed.top).toBeGreaterThanOrEqual(0);
      expect(placed.right).toBeLessThanOrEqual(pageSize.width);
      expect(placed.bottom).toBeLessThanOrEqual(pageSize.height);
    }
  });

  test('writes steps below each other', () => {
    const lines = ['2x=8', 'x=4'];
    const height = (stacked: boolean) => {
      const {top, bottom} = bounds(place({...below, lines, stacked}));
      return bottom - top;
    };
    expect(height(false)).toBeCloseTo(60);
    expect(height(true)).toBeGreaterThan(120);
  });

  describe('around other writing', () => {
    const under = line(480, 1530, 900, 1530);

    test('goes next to the equation if there is something below', () => {
      const placed = bounds(
        place(below, equation, pageWith(...equation, under)),
      );
      expect(placed.left).toBe(680);
      expect(placed.bottom).toBeLessThan(1500);
    });

    test('goes above if that is taken as well', () => {
      const next = line(700, 1380, 700, 1480);
      const placed = bounds(
        place(below, equation, pageWith(...equation, under, next)),
      );
      expect(placed.bottom).toBe(1340);
    });

    test('does not continue the line into other writing', () => {
      const next = line(690, 1380, 690, 1480);
      const placed = bounds(
        place(beside, equation, pageWith(...equation, next)),
      );
      expect(placed.top).toBeGreaterThan(1500);
    });

    test('finds the closest gap on a full page', () => {
      const page = pageWith(...equation);
      page.addRect({left: 0, top: 0, right: 1920, bottom: 1390});
      page.addRect({left: 0, top: 1470, right: 1920, bottom: 2000});
      page.addRect({left: 640, top: 1390, right: 1920, bottom: 1470});
      page.addRect({left: 0, top: 1390, right: 490, bottom: 1470});
      const placed = bounds(place(below, equation, page));
      expect(placed.top).toBeGreaterThan(2000);
      expect(placed.bottom).toBeLessThan(2130);
    });

    test('gets smaller if there is little space', () => {
      const page = pageWith(...equation);
      page.addRect({left: 0, top: 0, right: 1920, bottom: 1390});
      page.addRect({left: 640, top: 1390, right: 1920, bottom: 1470});
      page.addRect({left: 0, top: 1390, right: 490, bottom: 1470});
      page.addRect({left: 0, top: 1470, right: 1920, bottom: 1500});
      page.addRect({left: 0, top: 1584, right: 1920, bottom: 2559});
      const {top, bottom} = bounds(place(below, equation, page));
      expect(bottom - top).toBeCloseTo(48);
    });

    test('gives up on a full page', () => {
      const page = pageWith();
      page.addRect({left: 0, top: 0, right: 1920, bottom: 2560});
      expect(place(below, equation, page)).toBeNull();
    });
  });
});

describe('writing into the note', () => {
  // A single stroke.
  const minus = {...below, lines: ['-']};
  let page: any[];
  let pending: any[];
  const written = (uuid: string, points: Point[]) => ({
    uuid,
    type: 0,
    stroke: {
      points: {
        size: async () => points.length,
        getRange: async () => points,
      },
    },
  });

  beforeEach(() => {
    jest.resetAllMocks();
    page = [written('old', line(500, 1400, 500, 1460))];
    pending = [];
    const comm = jest.mocked(PluginCommAPI);
    comm.getCurrentFilePath.mockResolvedValue(ok('/n.note'));
    comm.getCurrentPageNum.mockResolvedValue(ok(2));
    comm.createElement.mockImplementation(async type =>
      ok({
        uuid: 'new',
        type,
        stroke: {
          points: {setRange: jest.fn(async () => true)},
          pressures: {setRange: jest.fn(async () => true)},
        },
      }),
    );
    jest.mocked(PluginNoteAPI.saveCurrentNote).mockResolvedValue(ok(true));
    jest
      .mocked(PluginFileAPI.getElements)
      .mockImplementation(async () => ok([...page]));
    // As on the device: new elements only show up after the note is reloaded.
    jest
      .mocked(PluginFileAPI.insertElements)
      .mockImplementation(async (_path, _page, elements) => {
        pending = elements;
        return ok(true);
      });
    comm.reloadFile.mockImplementation(async () => {
      page.push(...pending);
      return ok(true);
    });
    comm.lassoElements.mockResolvedValue(ok(true));
    comm.getLassoElements.mockImplementation(async () => ok([...pending]));
  });

  test('uses the pen and the layer of the equation', async () => {
    await insertAnswer(minus, target);
    expect(page).toHaveLength(2);
    expect(page[1]).toMatchObject({
      pageNum: 2,
      layerNum: 1,
      thickness: 300,
      stroke: {penType: 16, penColor: 0},
    });
    const [first, last, points] = page[1].stroke.points.setRange.mock.calls[0];
    expect([first, last]).toEqual([0, points.length - 1]);
    expect(
      points.every(
        (p: Point) => Number.isInteger(p.x) && Number.isInteger(p.y),
      ),
    ).toBe(true);
  });

  test('says so if strokes were skipped', async () => {
    jest.mocked(PluginCommAPI.reloadFile).mockResolvedValue(ok(true));
    await expect(insertAnswer(below, target)).rejects.toThrow('incomplete');
  });

  test('does not write on another page', async () => {
    jest.mocked(PluginCommAPI.getCurrentPageNum).mockResolvedValue(ok(3));
    await expect(insertAnswer(below, target)).rejects.toThrow('page');
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
  });

  test('selects the answer, so that it can be deleted right away', async () => {
    await insertAnswer(below, target);
    expect(PluginCommAPI.lassoElements).toHaveBeenCalledWith({
      left: 492,
      top: 1512,
      right: 646,
      bottom: 1588,
    });
    expect(PluginCommAPI.setLassoBoxState).not.toHaveBeenCalled();
  });

  test('keeps the selection on the page', async () => {
    const strokes = equation.map(s => s.map(p => ({x: p.x - 496, y: p.y})));
    await insertAnswer(below, {...target, strokes});
    expect(jest.mocked(PluginCommAPI.lassoElements).mock.calls[0][0].left).toBe(
      0,
    );
  });

  test('writes nothing if the page is full', async () => {
    page = Array.from({length: 2560 / 20}, (_, i) =>
      written(`${i}`, line(0, i * 20, 1920, i * 20)),
    );
    await expect(insertAnswer(below, target)).rejects.toThrow('free space');
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
    expect(PluginCommAPI.recycleElement).toHaveBeenCalledTimes(page.length);
  });

  test.each([
    ['other writing is in it', ok([{}, {}, {}, {uuid: 'old'}])],
    ['it cannot be read', {success: false}],
  ])('removes the selection if %s', async (_, selection) => {
    jest
      .mocked(PluginCommAPI.getLassoElements)
      .mockResolvedValue(selection as any);
    await insertAnswer(below, target);
    expect(PluginCommAPI.setLassoBoxState).toHaveBeenCalledWith(2);
  });

  test('does not report a failed selection', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    jest.mocked(PluginCommAPI.lassoElements).mockRejectedValue(new Error('x'));
    await insertAnswer(below, target);
    expect(warn).toHaveBeenCalled();
    expect(page).toHaveLength(1 + pending.length);
  });
});
