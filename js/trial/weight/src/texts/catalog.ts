export type Texts = { [key: string]: unknown }
type Values = Record<string, string | number>

let texts: Texts = {}

const isTexts = (value: unknown): value is Texts => typeof value === "object" && value !== null && !Array.isArray(value)

function merge(left: Texts, right: Texts): Texts {
  const merged = { ...left }
  for (const [key, value] of Object.entries(right)) {
    const before = merged[key]
    merged[key] = isTexts(before) && isTexts(value) ? merge(before, value) : value
  }
  return merged
}

/** Une page apporte ses textes avec elle : le catalogue commun ne porte que ceux de tous les écrans. */
export function addTexts(more: Texts): void {
  texts = merge(texts, more)
}

const find = (key: string): unknown => key.split(".").reduce<unknown>((at, name) => (isTexts(at) ? at[name] : undefined), texts)

/** Comme rails-i18n en français : 0 et 1 sont au singulier, sauf si le texte prévoit « zero ». */
function choose(found: unknown, count: unknown): unknown {
  if (!isTexts(found) || typeof count !== "number") return found
  if (count === 0 && "zero" in found) return found["zero"]
  return Math.abs(count) < 2 ? found["one"] : found["other"]
}

/** Un texte manquant se voit et se signale, sans casser l'écran de l'élève. */
export function t(key: string, values: Values = {}): string {
  const found = choose(find(key), values["count"])
  if (typeof found !== "string") {
    console.error(`texte manquant : ${key}`)
    return key
  }
  return found.replace(/%\{(\w+)\}/g, (hole, name: string) => String(values[name] ?? hole))
}

export function list(key: string): string[] {
  const found = find(key)
  return Array.isArray(found) ? found.map(String) : []
}
