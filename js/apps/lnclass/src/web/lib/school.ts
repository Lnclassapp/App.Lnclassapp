const STOPWORDS = new Set(["de", "du", "des", "la", "le", "les", "et", "en", "sur", "sous"])
const SIGLE_LENGTH = 4

const unaccent = (text: string): string => text.replace(/œ/g, "oe").replace(/Œ/g, "OE").normalize("NFD").replace(/\p{M}/gu, "")

/** `school_sigle` : le sigle de la base, sinon les initiales du nom : « LMT » pour « Lycée Moderne de Treichville ». */
export function schoolSigle({ sigle, name }: { sigle: string | null; name: string | null }): string {
  if (sigle?.trim()) return sigle.trim()
  const words = (unaccent(name ?? "").match(/\p{L}+/gu) ?? []).filter((word) => word.length >= 3 && !STOPWORDS.has(word.toLowerCase()))
  const [first, ...others] = words
  if (first === undefined) return ""
  if (others.length === 0) return first.slice(0, 3).toUpperCase()
  return words
    .slice(0, SIGLE_LENGTH)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase()
}
