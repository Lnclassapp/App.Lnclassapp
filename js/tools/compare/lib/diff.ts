/**
 * Différence ligne à ligne, par la plus longue suite commune : « - » côté Rails seul, « + » côté Node seul.
 * key : ce qui rend deux lignes égales ; « ~ » signale deux lignes de même clé et pourtant différentes.
 */
export function lineDifferences(
  left: readonly string[],
  right: readonly string[],
  key: (line: string) => string = (line) => line,
): string[] {
  const [a, b] = [left.map(key), right.map(key)]
  // lengths[i][j] : longueur de la plus longue suite commune à partir de a[i] et de b[j].
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  const at = (row: number, column: number): number => lengths[row]?.[column] ?? 0
  for (let row = a.length - 1; row >= 0; row--)
    for (let column = b.length - 1; column >= 0; column--) {
      const line = lengths[row]
      if (line) line[column] = a[row] === b[column] ? at(row + 1, column + 1) + 1 : Math.max(at(row + 1, column), at(row, column + 1))
    }
  const found: string[] = []
  let [row, column] = [0, 0]
  while (row < a.length || column < b.length)
    if (row < a.length && column < b.length && a[row] === b[column]) {
      if (left[row] !== right[column]) found.push(`~ ${left[row]} ≠ ${right[column]}`)
      row++
      column++
    } else if (column >= b.length || (row < a.length && at(row + 1, column) >= at(row, column + 1))) found.push(`- ${left[row++]}`)
    else found.push(`+ ${right[column++]}`)
  return found
}
