/** Float#round de Ruby : la moitié s'éloigne de zéro, avec sa correction de virgule flottante (1.005 → 1.01). */
export function round(value: number, digits = 0): number {
  const scale = 10 ** digits
  const size = Math.abs(value)
  const rounded = Math.round(size * scale)
  const corrected = digits > 0 && (rounded + 0.5) / scale <= size ? rounded + 1 : rounded
  return corrected === 0 ? 0 : (Math.sign(value) * corrected) / scale
}
