import { type StudyRoomData, StudyRoomGrading, type StudyRoomVerdict } from "./study-room-grading.ts"

/** Clé de question → sa part des 20 points. */
export type StudyRoomScale = Readonly<Record<string, number>>

export type StudyRoomRankEntry = {
  readonly rank: number | null
  readonly name: string
  readonly mark: number | null
  readonly own: boolean
}

const OUT_OF = 20

/** La note sur 20 d'une séance de révision : barème à parts égales, note, classement (ADR-0153). */
export const StudyRoomScoring = {
  OUT_OF,

  /**
   * Chaque question reçoit le demi-point inférieur de 20/n, puis l'écart à 20 est réparti par demi-points, un par question en partant
   * de la dernière. Au-delà de 40 questions (20/n < 0,5), même règle au centième.
   */
  manualScale(keys: readonly string[]): StudyRoomScale {
    const units = keys.length > 40 ? 100 : 2
    const base = Math.floor((OUT_OF * units) / keys.length)
    const extra = (OUT_OF * units) % keys.length
    return Object.fromEntries(keys.map((key, index) => [key, (base + (index >= keys.length - extra ? 1 : 0)) / units]))
  },

  /** Sujet corrigé seul : les 20 points sont répartis entre les seules questions qui se corrigent (les autres en sortent). */
  autoScale(questions: readonly StudyRoomData[], corrections: Readonly<Record<string, StudyRoomData>>): StudyRoomScale {
    return StudyRoomScoring.manualScale(
      questions.flatMap((question) => {
        const key = String(question.key)
        return StudyRoomGrading.isGradable(question, corrections[key] ?? {}) ? [key] : []
      }),
    )
  },

  /** La somme des parts des questions justes ; null sans aucune question jugée. */
  mark(scale: StudyRoomScale, verdicts: Readonly<Record<string, StudyRoomVerdict>>): number | null {
    const judged = Object.entries(verdicts)
    if (judged.length === 0) return null

    return sum(judged.map(([key, verdict]) => (verdict === "correct" ? shareOf(scale, key) : 0)))
  },

  /** Note décroissante, égalités au même rang (1, 2, 2, 4) ; sans note : en bas et sans rang. */
  rank(
    rows: readonly { readonly name: string | null; readonly mark: number | null; readonly own: boolean }[],
  ): readonly StudyRoomRankEntry[] {
    const named = rows.map(({ name, mark, own }) => ({ name: name ?? "", mark, own }))
    const marked = named.flatMap(({ mark, ...row }) => (mark === null ? [] : [{ ...row, mark }]))
    const ranked = marked
      .toSorted((a, b) => b.mark - a.mark || compare(a.name, b.name))
      .map((row) => ({ rank: 1 + marked.filter(({ mark }) => mark > row.mark).length, ...row }))
    const unmarked = named
      .filter(({ mark }) => mark === null)
      .toSorted((a, b) => compare(a.name, b.name))
      .map((row) => ({ rank: null, ...row }))
    return [...ranked, ...unmarked]
  },
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

function shareOf(scale: StudyRoomScale, key: string): number {
  const share = scale[key]
  if (share === undefined) throw new Error(`question hors du barème : ${key}`)
  return share
}

/** La somme compensée (Kahan-Babuska) de Ruby : au centième, une somme naïve donnerait une autre note, donc un autre rang. */
function sum(values: readonly number[]): number {
  let total = 0
  let correction = 0
  for (const value of values) {
    const next = total + value
    correction += Math.abs(total) >= Math.abs(value) ? total - next + value : value - next + total
    total = next
  }
  return total + correction
}
