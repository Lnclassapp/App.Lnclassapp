const MAX = 6
const MARKER = "___"

type InBlank = { readonly blank?: number | null }

/** Les cases d'une question (ADR questions à plusieurs cases §4). */
export const Blanks = {
  MAX,
  MARKER,

  /** Le nombre de cases : la plus haute case des réponses plus un ; 1 sans réponse. */
  count: (answers: readonly InBlank[]): number => Math.max(0, ...answers.map(({ blank }) => blank ?? 0)) + 1,

  /** Les réponses rangées par case ; une case sans réponse est une liste vide, une réponse sans `blank` est celle de la case 0. */
  cases: <T extends InBlank>(answers: readonly T[]): T[][] =>
    Array.from({ length: Blanks.count(answers) }, (_, index) => answers.filter(({ blank }) => (blank ?? 0) === index)),

  markers: (content: string | null): number => (content ?? "").split(MARKER).length - 1,

  /** Les types à une seule case refusent une réponse rattachée à une autre case. */
  singleCaseErrors: (answers: readonly InBlank[]): string[] => (answers.some(({ blank }) => (blank ?? 0) > 0) ? ["blank_not_allowed"] : []),

  /** Plus de six cases, ou autant de `___` que de cases quand il y en a plusieurs. Avec une case, chaque type garde sa règle. */
  layoutErrors(content: string, cases: readonly unknown[]): string[] {
    const errors: string[] = []
    if (cases.length > MAX) errors.push("too_many_blanks")
    if (cases.length > 1 && Blanks.markers(content) !== cases.length) errors.push("blank_markers_mismatch")
    return errors
  },
}
