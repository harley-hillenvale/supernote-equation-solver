import {PluginCommAPI, PluginFileAPI, PluginManager} from 'sn-plugin-lib';
import {captureLasso} from '../src/lasso';

jest.mock('sn-plugin-lib', () => ({
  Element: {TYPE_STROKE: 0},
  PluginCommAPI: {
    getCurrentFilePath: jest.fn(),
    getCurrentPageNum: jest.fn(),
    getLassoRect: jest.fn(),
    getLassoElements: jest.fn(),
    recycleElement: jest.fn(),
  },
  PluginFileAPI: {getPageSize: jest.fn()},
  PluginManager: {hasPermission: jest.fn(), requestPermission: jest.fn()},
}));

const mockComm = jest.mocked(PluginCommAPI);
const mockFile = jest.mocked(PluginFileAPI);
const mockManager = jest.mocked(PluginManager);

const ok = (result: unknown) => ({success: true, result}) as any;
const rect = {left: 1, top: 2, right: 30, bottom: 40};

function stroke(uuid: string, points: {x: number; y: number}[]) {
  const getRange = jest.fn(async (start: number, count: number) =>
    points.slice(start, start + count),
  );
  return {
    uuid,
    type: 0,
    stroke: {points: {size: async () => points.length, getRange}},
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockManager.hasPermission.mockResolvedValue(1);
  mockComm.getCurrentFilePath.mockResolvedValue(ok('/note/a.note'));
  mockComm.getCurrentPageNum.mockResolvedValue(ok(0));
  mockFile.getPageSize.mockResolvedValue(ok({width: 1404, height: 1872}));
  mockComm.getLassoRect.mockResolvedValue(ok(rect));
});

test('returns every point of each stroke and skips other elements', async () => {
  const points = [{x: 1, y: 2}, {x: 3, y: 4}, {x: 5, y: 6}];
  mockComm.getLassoElements.mockResolvedValue(
    ok([stroke('a', points), {uuid: 'b', type: 500, stroke: null}]),
  );

  const capture = await captureLasso();

  expect(capture.strokes).toEqual([points]);
  expect(capture.page).toBe(0); // page 0 is valid, not "missing"
  expect(capture.rect).toEqual(rect);
  expect(mockComm.recycleElement.mock.calls).toEqual([['a'], ['b']]);
});

test('reports SDK failures with the message and code', async () => {
  mockComm.getLassoElements.mockResolvedValue({
    success: false,
    error: {code: 1503, message: 'no read access'},
  });
  await expect(captureLasso()).rejects.toThrow(/no read access.*1503/);
});

test.each([1, 2])('continues when permission is granted (%i)', async answer => {
  mockManager.hasPermission.mockResolvedValue(0);
  mockManager.requestPermission.mockResolvedValue(answer);
  mockComm.getLassoElements.mockResolvedValue(ok([]));
  await expect(captureLasso()).resolves.toMatchObject({strokes: []});
});

test.each([0, -1])('stops when permission is refused (%i)', async answer => {
  mockManager.hasPermission.mockResolvedValue(0);
  mockManager.requestPermission.mockResolvedValue(answer);
  await expect(captureLasso()).rejects.toThrow(/not granted/);
  expect(mockComm.getLassoElements).not.toHaveBeenCalled();
});
