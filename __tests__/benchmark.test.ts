import {NativeModules} from 'react-native';
import {runBenchmark} from '../src/benchmark';
import {flatten} from '../src/recognizer';

jest.mock('sn-plugin-lib', () => ({
  PluginManager: {getPluginDirPath: async () => '/plugins/abc/'},
}));

const memory = {processMb: 100, processPeakMb: 500, freeMb: 900, totalMb: 3900, low: false};
const native = {
  unload: jest.fn(async () => null),
  memory: jest.fn(async () => memory),
  load: jest.fn(async () => 4200),
  recognize: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  NativeModules.EquationRecognizer = native;
  native.recognize.mockResolvedValue({
    latex: 'x=1', tokens: 5, complete: true, encodeMs: 2000, decodeMs: 1500,
  });
});

test('flattens points in order', () => {
  expect(flatten([[{x: 1, y: 2}, {x: 3, y: 4}], [{x: 5, y: 6}]])).toEqual([[1, 2, 3, 4], [5, 6]]);
});

test('measures the sample and the selection, then frees the model', async () => {
  const lines: string[] = [];
  await runBenchmark([[1, 2, 3, 4]], line => lines.push(line));

  expect(native.load).toHaveBeenCalledWith('/plugins/abc/texteller');
  expect(native.recognize).toHaveBeenCalledTimes(6);
  expect(native.recognize).toHaveBeenLastCalledWith([[1, 2, 3, 4]]);
  expect(lines).toContain('Yours 3: 3.5 s (image 2.0 s, 5 tokens 1.5 s)');
  expect(lines).toContain('Yours read as: x=1');
  expect(lines[lines.length - 1]).toBe('Finished');
});

test('frees the model when recognition fails', async () => {
  native.recognize.mockRejectedValue(new Error('OutOfMemoryError'));
  await expect(runBenchmark([], () => {})).rejects.toThrow('OutOfMemoryError');
  expect(native.unload).toHaveBeenCalledTimes(2); // once before loading, once after
});
