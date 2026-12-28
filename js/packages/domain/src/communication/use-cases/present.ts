/** Un droit accordé a un acteur, une ligne lue a un id. Comme un nil en Ruby, une absence ici est un bug : elle lève. */
export function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new TypeError("valeur absente")
  return value
}
