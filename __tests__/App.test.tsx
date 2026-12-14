import React from 'react';
import {Pressable, Text} from 'react-native';
import renderer, {act, type ReactTestRenderer} from 'react-test-renderer';
import App from '../App';
import {insertAnswer} from '../src/insert';

let mockLatex = '';
jest.mock('sn-plugin-lib', () => ({
  PluginManager: {
    registerButtonListener: () => ({remove: () => {}}),
    closePluginView: jest.fn(),
  },
}));
jest.mock('../src/lasso', () => ({
  captureLasso: async () => ({strokes: [[{x: 0, y: 0}]]}),
}));
jest.mock('../src/model', () => ({
  modelIsMissing: async () => false,
  loadModel: async () => {},
}));
jest.mock('../src/permissions', () => ({ensurePermission: async () => {}}));
jest.mock('../src/insert', () => ({insertAnswer: jest.fn(async () => {})}));
jest.mock('../src/equalsSign', () => ({
  dropInventedResult: (latex: string) => latex,
}));
jest.mock('../src/MathView', () => ({MathView: () => null}));
jest.mock('../src/recognizer', () => ({
  flatten: () => [],
  simplifyLatex: (latex: string) => latex,
  nativeRecognizer: () => ({
    recognize: async () => ({latex: mockLatex, complete: true}),
  }),
}));

jest.setTimeout(30000);

let app: ReactTestRenderer;
async function open(latex: string) {
  mockLatex = latex;
  await act(async () => {
    app = renderer.create(<App />);
  });
  // Loading the solver can take a while.
  while (!buttons().includes('Insert')) {
    await act(() => new Promise(resolve => setTimeout(resolve, 50)));
  }
}
const buttons = () =>
  app.root
    .findAllByType(Pressable)
    .map(button => button.findByType(Text).props.children as string);
const press = (label: string) =>
  act(async () => {
    await app.root
      .findAllByType(Pressable)
      .find(button => button.findByType(Text).props.children === label)!
      .props.onPress();
  });

beforeEach(() => jest.mocked(insertAnswer).mockClear());
afterEach(() => act(() => app.unmount()));

test('inserts only the answer, unless asked for the steps', async () => {
  await open('2x+5=13');
  expect(buttons()).toEqual(['Insert', 'Show steps', 'Close']);
  await press('Show steps');
  expect(buttons()).toEqual([
    'Insert answer',
    'Insert with steps',
    'Hide steps',
    'Close',
  ]);
  await press('Insert answer');
  expect(jest.mocked(insertAnswer).mock.calls[0][0].lines).toEqual(['x=4']);
});

test('inserts the steps', async () => {
  await open('2x+5=13');
  await press('Show steps');
  await press('Insert with steps');
  expect(jest.mocked(insertAnswer).mock.calls[0][0]).toMatchObject({
    lines: ['2x=8', 'x=4'],
    stacked: true,
  });
});

test('does not offer steps if there are none', async () => {
  await open('12\\times 7=');
  expect(buttons()).toEqual(['Insert', 'Close']);
});
