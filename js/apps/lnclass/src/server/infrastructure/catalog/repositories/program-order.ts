/** Rang 1 à 7, dans l'ordre ; une matière absente de la table n'a pas de rang (NULL, après les autres, par nom). */
const SLUGS = [
  ["mathematiques", "maths"],
  ["physique-chimie", "pc"],
  ["svt"],
  ["francais"],
  ["histoire-geographie", "histoire-geo", "hg"],
  ["edhc"],
  ["philosophie", "philo"],
] as const

const RANKS: ReadonlyMap<string, number> = new Map(SLUGS.flatMap((slugs, index) => slugs.map((slug) => [slug, index + 1] as const)))

export const ProgramOrder = { SLUGS, rank: (slug: string | null): number | null => RANKS.get(slug ?? "") ?? null }
