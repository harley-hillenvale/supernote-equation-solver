import {NativeModules} from 'react-native';
import {
  type Element,
  PluginCommAPI,
  PluginFileAPI,
  PluginNoteAPI,
} from 'sn-plugin-lib';
import {formatAnswer} from '../src/answer';
import {writeText} from '../src/handwriting';
import {
  findSpots,
  insertAndMove,
  insertAsElement,
  insertAsStrokes,
} from '../src/insert';

jest.mock('sn-plugin-lib', () => ({
  Element: {TYPE_STROKE: 0, TYPE_PICTURE: 200},
  PluginManager: {getPluginDirPath: async () => '/plugin'},
  PluginCommAPI: {
    createElement: jest.fn(),
    recycleElement: jest.fn(),
    getLassoElements: jest.fn(),
    resizeLassoRect: jest.fn(),
    setLassoBoxState: jest.fn(),
  },
  PluginFileAPI: {insertElements: jest.fn(), getElements: jest.fn()},
  PluginNoteAPI: {insertImage: jest.fn(), saveCurrentNote: jest.fn()},
}));

const ok = (result: unknown) => ({success: true, result} as any);
const pageSize = {width: 1920, height: 2560};
const target = {
  notePath: '/n.note',
  page: 2,
  pageSize,
  rect: {left: 540, top: 1429, right: 986, bottom: 1609},
  strokes: [],
  layer: 1,
  pen: {type: 16, color: 0, thickness: 300},
};
const spot = {left: 540, top: 1700, height: 90};
const moved = {left: 540, top: 1700, right: 840, bottom: 1850};
let page: any[];
const insertCall = () =>
  jest.mocked(PluginFileAPI.insertElements).mock.calls[0] as [
    string,
    number,
    Element[],
  ];

beforeEach(() => {
  jest.clearAllMocks();
  page = [{uuid: 'old', type: 0}];
  NativeModules.EquationRecognizer = {
    renderText: async () => ({width: 300, height: 150}),
  };
  jest.mocked(PluginCommAPI.createElement).mockImplementation(async type => {
    const accessor = () => ({setRange: jest.fn(async () => true)});
    return ok({
      uuid: 'new',
      type,
      stroke: type === 0 ? {points: accessor(), pressures: accessor()} : null,
    });
  });
  jest
    .mocked(PluginFileAPI.getElements)
    .mockImplementation(async () => ok([...page]));
  jest
    .mocked(PluginFileAPI.insertElements)
    .mockImplementation(async (_p, _n, elements) => {
      page.push(...elements);
      return ok(true);
    });
  jest.mocked(PluginNoteAPI.insertImage).mockResolvedValue(ok(true));
  jest.mocked(PluginNoteAPI.saveCurrentNote).mockResolvedValue(ok(true));
  jest.mocked(PluginCommAPI.resizeLassoRect).mockImplementation(async rect => {
    page.push({uuid: 'p', type: 200, picture: {rect}});
    return ok(true);
  });
});

test('puts lines below the selection, or above it at the end of the page', () => {
  expect(findSpots(target, 2)).toEqual([
    {left: 540, top: 1699, height: 90},
    {left: 540, top: 1879, height: 90},
  ]);
  const low = {...target.rect, top: 2300, bottom: 2480};
  expect(findSpots({rect: low, pageSize}, 2).map(s => s.top)).toEqual([
    1940, 2120,
  ]);
});

test('writes strokes with the pen and on the layer of the equation', async () => {
  await insertAsStrokes('x = 4', spot, target);
  const [path, number, elements] = jest.mocked(PluginFileAPI.insertElements)
    .mock.calls[0];
  expect([path, number, elements.length]).toEqual(['/n.note', 2, 5]);
  expect(elements[0]).toMatchObject({
    pageNum: 2,
    layerNum: 1,
    thickness: 300,
    stroke: {penType: 16, penColor: 0},
  });
  const [from, to, points] = jest.mocked(
    (elements[0] as Element).stroke!.points.setRange,
  ).mock.calls[0];
  expect([from, to]).toEqual([0, points.length - 1]);
  expect(points[0]).toEqual({x: 540, y: 1736});
});

test('keeps a long answer on the page', async () => {
  await insertAsStrokes(
    'x = 1234567890123456789012345678901234567890',
    spot,
    target,
  );
  const [, , elements] = insertCall();
  const xs = elements.flatMap(e =>
    jest.mocked(e.stroke!.points.setRange).mock.calls[0][2].map(p => p.x),
  );
  expect(Math.max(...xs)).toBeLessThan(pageSize.width);
});

test('notices elements that were silently skipped', async () => {
  jest.mocked(PluginFileAPI.insertElements).mockResolvedValue(ok(true));
  await expect(insertAsStrokes('x', spot, target)).rejects.toThrow(
    'Only 0 of 2',
  );
  await expect(insertAsElement('x', spot, target)).rejects.toThrow('not added');
});

test('inserts a picture at its position', async () => {
  await insertAsElement('x = 4', spot, target);
  expect(page[1]).toMatchObject({
    type: 200,
    picture: {picturePath: '/plugin/answer-element.png', rect: moved},
  });
});

test('moves the new image', async () => {
  jest
    .mocked(PluginCommAPI.getLassoElements)
    .mockResolvedValue(ok([{uuid: 'p', type: 200}]));
  await insertAndMove('x = 4', spot, target);
  expect(PluginCommAPI.resizeLassoRect).toHaveBeenCalledWith(moved);
});

test.each([[[0]], [[200, 0]], [[]]])(
  'never moves a selection of types %j',
  async types => {
    jest
      .mocked(PluginCommAPI.getLassoElements)
      .mockResolvedValue(ok(types.map(type => ({uuid: 'u', type}))));
    await expect(insertAndMove('x = 4', spot, target)).rejects.toThrow(
      'not selected',
    );
    expect(PluginCommAPI.resizeLassoRect).not.toHaveBeenCalled();
  },
);

test.each([
  [['3', '-3'], 'x', 'x = 3 or x = -3'],
  [['2^(1/2)'], 'x', 'x = √2'],
  [['(1/6)*pi+2*n*pi'], 'x', 'x = (1/6)·π+2n·π'],
  [['2+3*x^2'], null, '= 2+3x^2'],
  [['No solution'], 'x', 'No solution'],
])('formats %j', (results, variable, expected) => {
  const text = formatAnswer({input: '', results, variable});
  expect(text).toBe(expected);
  expect(writeText(text, 60).width).toBeGreaterThan(0);
});
