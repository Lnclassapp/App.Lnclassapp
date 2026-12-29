/** « Leçon 3 — progression DPFC 2026-2027 » → 3. */
export function lessonNumber(subtitle: string | null): number | null {
  const digits = subtitle?.match(/le[cç]on[ \t\r\n\f\v]+(\d+)/i)?.[1]
  return digits === undefined ? null : Number(digits)
}

/** La partie qui suit le numéro : « Progression DPFC 2026-2027 ». */
export function lessonProgression(subtitle: string | null): string | null {
  const cut = subtitle?.match(/[ \t\r\n\f\v]+[—–-][ \t\r\n\f\v]+/)
  const progression = subtitle && cut?.index !== undefined ? subtitle.slice(cut.index + cut[0].length) : ""
  return progression.trim() ? progression.charAt(0).toUpperCase() + progression.slice(1) : null
}
