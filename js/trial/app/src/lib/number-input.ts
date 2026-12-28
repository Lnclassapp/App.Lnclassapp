const NUMBER = /^-?\d+(?:\.\d+)?$/

/** Même lecture que le site (numeric_controller) : virgule ou point, moins typographique, espaces des milliers. */
export const isNumber = (text: string): boolean =>
  NUMBER.test(
    text
      .trim()
      .replace("−", "-")
      .replace(/(\d)[ \u00a0\u202f](?=\d)/g, "$1")
      .replace(",", "."),
  )

export function toggleSign(text: string): string {
  const value = text.trim()
  return /^[-−]/.test(value) ? value.slice(1) : `-${value}`
}
