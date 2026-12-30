const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/

/** Un nombre décimal exact, comme BigDecimal : 0,1 + 0,2 vaut 0,3. Vaut int ÷ 10^scale. */
export class Decimal {
  readonly int: bigint
  readonly scale: number

  private constructor(int: bigint, scale: number) {
    this.int = int
    this.scale = scale
  }

  /** « -3.50 », « 1e-7 » ; null pour tout autre texte. */
  static parse(text: string): Decimal | null {
    const match = DECIMAL.exec(text)
    if (!match) return null

    const [, sign = "", whole = "", fraction = "", exponent = "0"] = match
    const scale = fraction.length - Number(exponent)
    const digits = BigInt(`${sign}${whole}${fraction}${"0".repeat(Math.max(-scale, 0))}`)
    return new Decimal(digits, Math.max(scale, 0))
  }

  /** L'écriture la plus courte du nombre, celle que rend BigDecimal(value.to_s) ; null s'il n'est pas fini. */
  static from(value: number): Decimal | null {
    return Decimal.parse(String(value))
  }

  /** La valeur en unités de 10^-scale ; scale au moins égale à celle du nombre. */
  at(scale: number): bigint {
    return this.int * BigInt(`1${"0".repeat(scale - this.scale)}`)
  }

  equals(other: Decimal): boolean {
    return this.isCloseTo(other, 0)
  }

  /** |this − wanted| ≤ tolerance, sans arrondi. */
  isCloseTo(wanted: Decimal, tolerance: number): boolean {
    const margin = Decimal.from(tolerance)
    if (margin === null) throw new RangeError(`marge illisible : ${tolerance}`)

    const scale = Math.max(this.scale, wanted.scale, margin.scale)
    const gap = this.at(scale) - wanted.at(scale)
    return (gap < 0n ? -gap : gap) <= margin.at(scale)
  }
}
