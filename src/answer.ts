import type {Solution} from './solver';

/** A solution as one line of plain text, such as "x = 3 or x = -3". */
export function formatAnswer({results, variable}: Solution): string {
  return results
    .map(result =>
      // Sentences such as "No solution" are shown as they are.
      variable && !/ /.test(result)
        ? `${variable} = ${tidy(result)}`
        : / /.test(result)
        ? result
        : `= ${tidy(result)}`,
    )
    .join(' or ');
}

/** Turns "2*pi*x^(1/2)" into "2π·√(x)". */
function tidy(expression: string): string {
  return expression
    .replace(/\bpi\b/g, 'π')
    .replace(/\blog\b/g, 'ln')
    .replace(/(\([^()]*\)|[A-Za-z0-9.π]+)\^\(1\/2\)/g, (_, base: string) =>
      base.startsWith('(') || base.length === 1 ? `√${base}` : `√(${base})`,
    )
    .replace(/(^|[^A-Za-z0-9.])(\d+)\*(?=[a-zπ√(])/g, '$1$2')
    .replace(/\*/g, '·')
    .replace(/([+])-/g, '-');
}
