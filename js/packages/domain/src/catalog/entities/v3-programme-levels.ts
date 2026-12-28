/**
 * Les dossiers de niveaux de docs/contenus/lecons-traitees/ dont Staging crée les leçons absentes (ADR-0123). 3ème n'en fait pas partie
 * (programme antérieur) : sur Staging, seules ses leçons à sujets de devoir se chargent (ADR-0122). Develop charge tous les dossiers.
 */
const DIRECTORIES: ReadonlySet<string> = new Set([
  ...["tle", "tle-a1", "tle-a2", "tle-c", "tle-d"],
  ...["1ere", "1ere-a1", "1ere-a2", "1ere-c", "1ere-d"],
  ...["2nde", "2nde-a", "2nde-c"],
  ...["4eme", "5eme", "6eme"],
])

export const V3ProgrammeLevels = {
  DIRECTORIES,
  include: (directory: string | null): boolean => directory !== null && DIRECTORIES.has(directory),
}
