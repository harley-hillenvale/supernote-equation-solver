import {CannotSolve, solve} from './solver';

// Digits that a handwritten letter can be mistaken for.
const LOOKALIKES: Record<string, string> = {
  '1': 'l',
  '2': 'z',
  '5': 's',
  '6': 'b',
  '9': 'q',
};
const MAX_SUGGESTIONS = 3;

/**
 * Nobody writes 111=77, so one of these digits must be a letter. Returns the equations
 * that may have been meant, such as 11l=77, with the likeliest first.
 */
export function suggestLetters(latex: string): string[] {
  const withoutCommands = latex.replace(/\\[a-zA-Z]+/g, '');
  if (!latex.includes('=') || /[a-zA-Z]/.test(withoutCommands)) {
    return [];
  }
  try {
    if (solve(latex).results[0] !== 'No solution') {
      return [];
    }
  } catch {
    return [];
  }

  const suggestions: {latex: string; rank: number}[] = [];
  for (const match of latex.matchAll(/\d+(\.\d+)?/g)) {
    const number = match[0];
    const letter = LOOKALIKES[number.slice(-1)];
    const coefficient = number.slice(0, -1);
    // 1l would be written as l, and decimals are rarely coefficients.
    if (!letter || coefficient === '1' || number.includes('.')) {
      continue;
    }
    const before = latex.slice(0, match.index);
    // Keeps \cdot 1 from becoming \cdotl.
    const space = coefficient === '' && /[a-zA-Z]$/.test(before) ? ' ' : '';
    const after = latex.slice(match.index! + number.length);
    const suggestion = before + coefficient + space + letter + after;
    const rank = rankSolution(suggestion);
    if (rank !== null) {
      suggestions.push({
        latex: suggestion,
        rank: 2 * rank + (coefficient === '' ? 1 : 0),
      });
    }
  }
  return suggestions
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_SUGGESTIONS)
    .map(suggestion => suggestion.latex);
}

/** Simple solutions are the likeliest. Returns null if there is none. */
function rankSolution(latex: string): number | null {
  try {
    const {results, variable} = solve(latex);
    if (variable === null || results[0] === 'No real solution') {
      return null;
    }
    if (results.every(result => /^\d+$/.test(result))) {
      return 0;
    }
    return results.every(result => /^-?\d+$/.test(result)) ? 1 : 2;
  } catch (e) {
    if (e instanceof CannotSolve) {
      return null;
    }
    throw e;
  }
}
