export type BaseLevel = { readonly name: string; readonly cycle: "first" | "second"; readonly position: number }
export type BaseMaterial = { readonly name: string; readonly shortname: string; readonly category: "literature" | "science" | "other" }

const MATERIALS: readonly BaseMaterial[] = [
  { name: "Mathématiques", shortname: "Maths", category: "science" },
  { name: "Physique-Chimie", shortname: "PC", category: "science" },
  { name: "SVT", shortname: "SVT", category: "science" },
  { name: "Français", shortname: "Français", category: "literature" },
  { name: "Histoire-Géographie", shortname: "HG", category: "literature" },
  { name: "Philosophie", shortname: "Philo", category: "literature" },
]

/** Le référentiel de base des semis de développement et du complément de Develop (ADR-0034, ADR-0123). */
export const BaseReferential = {
  /** La position d'un niveau est son rang dans le programme (6ème = 1). */
  LEVELS: [
    { name: "6ème", cycle: "first", position: 1 },
    { name: "5ème", cycle: "first", position: 2 },
    { name: "4ème", cycle: "first", position: 3 },
    { name: "3ème", cycle: "first", position: 4 },
    { name: "2nde", cycle: "second", position: 5 },
    { name: "1ère", cycle: "second", position: 6 },
    { name: "Tle", cycle: "second", position: 7 },
  ] satisfies readonly BaseLevel[] as readonly BaseLevel[],
  SERIES_BY_LEVEL: { "2nde": ["A", "C"], "1ère": ["A1", "A2", "C", "D"], Tle: ["A1", "A2", "C", "D"] } as Readonly<
    Record<string, readonly string[]>
  >,
  MATERIALS,
  /** Les matières du programme : celles de la base et l'EDHC, septième (ADR-0123 §8) ; les semis de développement gardent MATERIALS. */
  PROGRAMME_MATERIALS: [...MATERIALS, { name: "EDHC", shortname: "EDHC", category: "other" }] as readonly BaseMaterial[],
}
