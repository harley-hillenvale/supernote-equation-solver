import {
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
  type Point,
} from 'sn-plugin-lib';
import {digitHeight, insertStrokes, placeAnswer} from '../src/insert';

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
  test('matches the height of the handwriting', () => {
    expect(digitHeight(equation)).toBe(60);
    const {top, bottom} = bounds(placeAnswer(below, target));
    expect(bottom - top).toBeCloseTo(60);
  });

  test('puts the solution of an equation below it', () => {
    expect(bounds(placeAnswer(below, target))).toMatchObject({
      left: 500,
      top: 1520,
    });
  });

  test('puts it above at the bottom of the page', () => {
    const low = equation.map(s => s.map(p => ({x: p.x, y: p.y + 1050})));
    const placed = bounds(placeAnswer(below, {strokes: low, pageSize}));
    expect(placed.bottom).toBeLessThan(2450);
  });

  test('continues the line of a calculation', () => {
    const placed = bounds(placeAnswer(beside, target));
    expect(placed.left).toBeGreaterThan(620);
    expect(placed.top).toBeGreaterThan(1380);
    expect(placed.bottom).toBeLessThan(1480);
  });

  test('goes below if the line is full', () => {
    const right = equation.map(s => s.map(p => ({x: p.x + 1270, y: p.y})));
    const placed = bounds(placeAnswer(beside, {strokes: right, pageSize}));
    expect(placed.top).toBeGreaterThan(1460);
    expect(placed.right).toBeLessThan(pageSize.width);
  });

  test('keeps long answers on the page', () => {
    for (const lines of [
      ['x=12345678901234567890123456789012345678901234567890'],
      Array.from({length: 40}, (_, i) => `x=${i}`),
    ]) {
      const placed = bounds(placeAnswer({...below, lines}, target));
      expect(placed.left).toBeGreaterThanOrEqual(0);
      expect(placed.top).toBeGreaterThanOrEqual(0);
      expect(placed.right).toBeLessThanOrEqual(pageSize.width);
      expect(placed.bottom).toBeLessThanOrEqual(pageSize.height);
    }
  });
});

describe('writing into the note', () => {
  let page: any[];
  let pending: any[];

  beforeEach(() => {
    jest.resetAllMocks();
    page = [{uuid: 'old', type: 0}];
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
    await insertStrokes([line(1.4, 2, 3, 4)], target);
    expect(page).toHaveLength(2);
    expect(page[1]).toMatchObject({
      pageNum: 2,
      layerNum: 1,
      thickness: 300,
      stroke: {penType: 16, penColor: 0},
    });
    expect(page[1].stroke.points.setRange).toHaveBeenCalledWith(0, 1, [
      {x: 1, y: 2},
      {x: 3, y: 4},
    ]);
  });

  test('says so if strokes were skipped', async () => {
    jest.mocked(PluginCommAPI.reloadFile).mockResolvedValue(ok(true));
    await expect(insertStrokes(equation, target)).rejects.toThrow(
      'incomplete',
    );
  });

  test('does not write on another page', async () => {
    jest.mocked(PluginCommAPI.getCurrentPageNum).mockResolvedValue(ok(3));
    await expect(insertStrokes(equation, target)).rejects.toThrow(
      'page',
    );
    expect(PluginFileAPI.insertElements).not.toHaveBeenCalled();
  });

  test('selects the answer, so that it can be deleted right away', async () => {
    await insertStrokes(equation, target);
    expect(PluginCommAPI.lassoElements).toHaveBeenCalledWith({
      left: 492,
      top: 1392,
      right: 628,
      bottom: 1468,
    });
    expect(PluginCommAPI.setLassoBoxState).not.toHaveBeenCalled();
  });

  test('keeps the selection on the page', async () => {
    await insertStrokes([line(2, 3, 1918, 2559)], target);
    expect(PluginCommAPI.lassoElements).toHaveBeenCalledWith({
      left: 0,
      top: 0,
      right: 1920,
      bottom: 2560,
    });
  });

  test.each([
    ['other writing is in it', ok([{}, {}, {}, {uuid: 'old'}])],
    ['it cannot be read', {success: false}],
  ])('removes the selection if %s', async (_, selection) => {
    jest
      .mocked(PluginCommAPI.getLassoElements)
      .mockResolvedValue(selection as any);
    await insertStrokes(equation, target);
    expect(PluginCommAPI.setLassoBoxState).toHaveBeenCalledWith(2);
  });

  test('does not report a failed selection', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    jest.mocked(PluginCommAPI.lassoElements).mockRejectedValue(new Error('x'));
    await insertStrokes(equation, target);
    expect(warn).toHaveBeenCalled();
    expect(page).toHaveLength(4);
  });
});
