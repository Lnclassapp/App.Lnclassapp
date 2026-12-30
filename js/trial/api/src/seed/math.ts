import katex from "katex"

// Les formules s'écrivent entre $…$ dans les textes du seed. Une formule fausse arrête le seed : rien de cassé n'arrive à l'écran.
const FORMULA = /\$([^$]+)\$/g

export const withMath = (html: string): string =>
  html.replace(FORMULA, (_, tex: string) => katex.renderToString(tex, { throwOnError: true, strict: "error", trust: false }))

export const countFormulas = (html: string): number => [...html.matchAll(FORMULA)].length
