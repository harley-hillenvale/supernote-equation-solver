import {simplifyLatex} from '../src/recognizer';
import {suggestLetters} from '../src/suggestions';

jest.mock('sn-plugin-lib', () => ({}));

test.each([
  ['111=77', '11l=77'],
  ['22+7=21', '2z+7=21'],
  ['55=60', '5s=60'],
  ['66-9=15', '6b-9=15'],
  ['99=81', '9q=81'],
  ['31+2=14', '3l+2=14'],
  ['\\frac{1}{3}=7', '\\frac{l}{3}=7'],
  ['3\\cdot1=12', '3\\cdot l=12'],
])('for %s suggests %s first', (latex, expected) => {
  const suggestions = suggestLetters(latex);
  expect(suggestions[0]).toBe(expected);
  expect(suggestions.length).toBeLessThanOrEqual(3);
});

test.each(['2+8=10', '2+8=', '2x+3=2x+5', '2x+5=13', '1+', 'a=b=c', '3=4'])(
  'suggests nothing for %s',
  latex => {
    expect(suggestLetters(latex)).toEqual([]);
  },
);

test('reads a looped l as an l', () => {
  expect(simplifyLatex('11\\ell=77')).toBe('11l=77');
});
