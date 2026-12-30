import { type Illustration, subjectIllustration } from "#web/lib/subjects.ts"

const TINTS = new Map([
  ["6eme", "bg-tint-yellow"],
  ["5eme", "bg-tint-green"],
  ["4eme", "bg-tint-lilac"],
  ["3eme", "bg-tint-indigo"],
  ["2nde", "bg-tint-lavender"],
  ["1ere", "bg-tint-red"],
  ["tle", "bg-tint-pink"],
])

/** `level_illustration` : le dessin d'un niveau par son slug figé (UDR-0074 §3.6) ; tout autre → le dessin générique. */
export function levelIllustration(slug: string): Illustration {
  const tint = TINTS.get(slug)
  return tint ? { path: `levels/${slug}.svg`, tint } : subjectIllustration(null)
}
