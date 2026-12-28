import navigation from "#i18n/generated/shared/navigation.ts"
import { type Messages, translate } from "#i18n/index.ts"

export type Illustration = { path: string; tint: string }

const FILES: readonly [slugs: readonly string[], file: string, tint: string][] = [
  [["mathematiques", "maths"], "maths", "bg-tint-indigo"],
  [["physique-chimie", "pc"], "physique-chimie", "bg-tint-lilac"],
  [["svt", "sciences-de-la-vie-et-de-la-terre"], "svt", "bg-tint-green"],
  [["francais"], "francais", "bg-tint-yellow"],
  [["histoire-geographie", "histoire-geo", "hg"], "histoire-geographie", "bg-tint-lavender"],
  [["edhc"], "edhc", "bg-tint-pink"],
  [["philosophie", "philo"], "philosophie", "bg-tint-pink"],
  [["invite"], "inviter", "bg-tint-red"],
]
const ILLUSTRATIONS = new Map(
  FILES.flatMap(([slugs, file, tint]) => slugs.map((slug): [string, Illustration] => [slug, { path: `subjects/${file}.svg`, tint }])),
)

/** `subject_illustration` : l'image d'une matière par son slug, ou « invite » ; toute autre → générique. */
export const subjectIllustration = (slug: string | null): Illustration =>
  ILLUSTRATIONS.get(slug ?? "") ?? { path: "subjects/generique.svg", tint: "bg-mist" }

/** `subject_short_label` : « Maths » ; null sans libellé court, l'écran garde le nom entier. */
export const subjectShortLabel = (slug: string | null): string | null =>
  slug ? translate(navigation as Messages, `shared.subjects.short.${slug}`) : null

const LEVEL_TINTS = [
  "bg-tint-indigo",
  "bg-tint-green",
  "bg-tint-yellow",
  "bg-tint-pink",
  "bg-tint-lilac",
  "bg-tint-red",
  "bg-tint-lavender",
] as const
/** `level_tint` : la teinte des ronds de niveaux, en rotation. */
export const levelTint = (index: number): string => LEVEL_TINTS[index % LEVEL_TINTS.length] ?? LEVEL_TINTS[0]
