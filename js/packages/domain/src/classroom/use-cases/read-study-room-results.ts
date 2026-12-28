import { isBlank } from "../../identity/validation.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { StudyRoomAnswerKey, StudyRoomAnswerKeyEntry } from "../entities/study-room-answer-key.ts"
import type { StudyRoomCopyView } from "../entities/study-room-copy-view.ts"
import { type StudyRoomData, StudyRoomGrading, type StudyRoomVerdict } from "../entities/study-room-grading.ts"
import type { StudyRoomResults } from "../entities/study-room-results.ts"
import { StudyRoomRetention } from "../entities/study-room-retention.ts"
import { type StudyRoomRankEntry, type StudyRoomScale, StudyRoomScoring } from "../entities/study-room-scoring.ts"
import type { StudyRoomViewer } from "../entities/study-room-viewer.ts"
import type { StudyRoomResultsGrant, StudyRoomResultsPolicy } from "../policies/study-room-results-policy.ts"
import type {
  StudyRoomCopyRow,
  StudyRoomGradeRow,
  StudyRoomLoaded,
  StudyRoomResultsRepositoryPort,
  StudyRoomResultsState,
} from "../ports/study-room-results-repository-port.ts"

type Dependencies = {
  policy: (typeof StudyRoomResultsPolicy)["read"]
  results: Pick<StudyRoomResultsRepositoryPort, "state" | "load">
  clock: Clock
}

type Verdicts = Readonly<Record<string, StudyRoomVerdict>>
type Reading = {
  readonly loaded: StudyRoomLoaded
  readonly state: StudyRoomResultsState
  readonly grant: StudyRoomResultsGrant
  readonly viewer: StudyRoomViewer
  readonly scale: StudyRoomScale
  /** Le nom court de chaque autre élève, par studentId. */
  readonly names: ReadonlyMap<number, string>
}

/** Les résultats d'une séance terminée, réduits à ce que le lecteur a le droit de voir (ADR-0153). */
export class ReadStudyRoomResults {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : not_found (séance ou sujet absents), forbidden, unavailable (avant la clôture), expired (conservation écoulée). */
  async call({ sessionId, viewer }: { sessionId: number; viewer: StudyRoomViewer }): Promise<Result<StudyRoomResults>> {
    const { policy, results, clock } = this.#deps
    const state = await results.state({ sessionId, viewer })
    if (!state?.subject) return failure("not_found")
    const grant = policy(viewer, state)
    if (grant === null) return failure("forbidden")
    const now = clock.now()
    if (state.window.state(now) !== "closed") return failure("unavailable")
    if (StudyRoomRetention.isExpired(state.window.endsAt, now)) return failure("expired")

    const loaded = await results.load({ sessionId, corrections: state.automatic })
    const others = loaded.copies.filter((row) => !isOwn(row, viewer))
    return success(build({ loaded, state, grant, viewer, scale: scaleOf(loaded, state), names: shortNames(others) }))
  }
}

function build(reading: Reading): StudyRoomResults {
  const { loaded, state, grant, viewer, scale } = reading
  const views = loaded.copies.map((row) => copyView(row, reading))
  return {
    questions: loaded.questions,
    scale,
    key: answerKey(loaded, state),
    copies: grant.copies ? views : [],
    ranking: ranking(views, state, viewer),
    canReadCopies: grant.copies,
    canRank: grant.ranking,
    canGrade: grant.grading,
    canPublish: grant.publishing && !state.keyPublished,
  }
}

const isOwn = (row: StudyRoomCopyRow, viewer: StudyRoomViewer): boolean => viewer.student && row.studentId === viewer.userId
const keyOf = (question: StudyRoomData): string => String(question.key)
const correctionOf = (loaded: StudyRoomLoaded, question: StudyRoomData): StudyRoomData => loaded.corrections[keyOf(question)] ?? {}

/** Les 20 points répartis à parts égales (entre les questions qui se corrigent seules, pour un sujet corrigé seul). */
const scaleOf = ({ questions, corrections }: StudyRoomLoaded, state: StudyRoomResultsState): StudyRoomScale =>
  state.automatic ? StudyRoomScoring.autoScale(questions, corrections) : StudyRoomScoring.manualScale(questions.map(keyOf))

/** Les participants, plus le lecteur lui-même s'il est absent : il y figure avec 0. Les autres absents n'y sont pas. */
function ranking(
  views: readonly StudyRoomCopyView[],
  state: StudyRoomResultsState,
  viewer: StudyRoomViewer,
): readonly StudyRoomRankEntry[] {
  const rows = views.map(({ name, mark, own }) => ({ name, mark, own }))
  const absent = viewer.student && state.participation === "none" ? [{ name: "", mark: 0, own: true }] : []
  return StudyRoomScoring.rank([...rows, ...absent])
}

function answerKey(loaded: StudyRoomLoaded, state: StudyRoomResultsState): StudyRoomAnswerKey {
  if (state.automatic) {
    const entries = loaded.questions
      .map((question) => [keyOf(question), automaticEntry(question, correctionOf(loaded, question))] as const)
      .filter(([, entry]) => Object.keys(entry).length > 0)
    return { kind: "automatic", entries: Object.fromEntries(entries) }
  }
  if (!state.keyPublished) return { kind: "pending", entries: {} }
  return { kind: "manual", entries: Object.fromEntries(Object.entries(loaded.keyEntries).map(([key, text]) => [key, { text }])) }
}

function automaticEntry(question: StudyRoomData, correction: StudyRoomData): StudyRoomAnswerKeyEntry {
  const text = StudyRoomGrading.expected(question, correction)
  const explanation = typeof correction.explanation === "string" ? correction.explanation : null
  return { ...(text === null ? {} : { text }), ...(explanation === null || isBlank(explanation) ? {} : { explanation }) }
}

/**
 * Une note saisie à la main au lot E sur un sujet tiré d'un cours est ignorée : la note calculée des verdicts fait foi (seule
 * l'appréciation reste lue). Verdicts, points par question et appréciation : le lecteur pour sa copie, les correcteurs pour toutes. La
 * note sur 20 est celle du classement, lue de tous. Sujet corrigé seul : le verdict est celui de la correction ; sujet libre : celui
 * que le correcteur a marqué (points > 0 : juste), absent tant que la copie n'est pas notée.
 */
function copyView(row: StudyRoomCopyRow, reading: Reading): StudyRoomCopyView {
  const { loaded, state, grant, viewer, scale } = reading
  const own = isOwn(row, viewer)
  const detailed = own || grant.grading
  const grade = loaded.grades.get(row.studentId) ?? null
  const verdicts = state.automatic ? automaticVerdicts(loaded, row) : markedVerdicts(grade)
  return {
    studentPublicId: row.publicId,
    name: displayName(row, own, reading),
    own,
    answers: row.answers,
    verdicts: detailed ? verdicts : {},
    points: detailed ? pointsOf(verdicts, scale) : {},
    mark: state.automatic ? StudyRoomScoring.mark(scale, verdicts) : (grade?.mark ?? null),
    comment: detailed ? (grade?.comment ?? null) : null,
  }
}

const markedVerdicts = (grade: StudyRoomGradeRow | null): Verdicts =>
  Object.fromEntries(Object.entries(grade?.questionPoints ?? {}).map(([key, points]) => [key, points > 0 ? "correct" : "wrong"]))

function pointsOf(verdicts: Verdicts, scale: StudyRoomScale): Record<string, number> {
  return Object.fromEntries(
    Object.entries(verdicts).map(([key, verdict]) => {
      const share = verdict === "correct" ? scale[key] : 0
      if (share === undefined) throw new Error(`question hors du barème : ${key}`)
      return [key, share]
    }),
  )
}

const automaticVerdicts = (loaded: StudyRoomLoaded, { answers }: StudyRoomCopyRow): Verdicts =>
  Object.fromEntries(
    loaded.questions.flatMap((question) => {
      const key = keyOf(question)
      const verdict = StudyRoomGrading.verdict(question, correctionOf(loaded, question), answers[key])
      return verdict === null ? [] : [[key, verdict]]
    }),
  )

/** Les correcteurs voient le nom entier ; entre élèves, le prénom et l'initiale du nom (les salles privées croisent les établissements). */
function displayName(row: StudyRoomCopyRow, own: boolean, { grant, names }: Reading): string {
  if (grant.grading) return `${row.firstName} ${row.lastName}`
  return own ? row.firstName : (names.get(row.studentId) ?? row.firstName)
}

/**
 * Homonymes (« Bintou D. » deux fois) : un numéro les distingue (« Bintou D. 1 », « Bintou D. 2 »), sans jamais dévoiler plus du nom. Le
 * numéro suit l'identifiant public, ordre neutre et stable ; le lecteur, qui se lit « Toi », n'en prend pas.
 */
function shortNames(rows: readonly StudyRoomCopyRow[]): ReadonlyMap<number, string> {
  const names = new Map<number, string>()
  for (const [name, same] of Map.groupBy(rows, shortName)) {
    const ordered = same.toSorted((a, b) => (a.publicId < b.publicId ? -1 : a.publicId > b.publicId ? 1 : 0))
    for (const [index, { studentId }] of ordered.entries()) names.set(studentId, same.length < 2 ? name : `${name} ${index + 1}`)
  }
  return names
}

function shortName({ firstName, lastName }: StudyRoomCopyRow): string {
  const [initial] = lastName
  return initial === undefined || isBlank(lastName) ? firstName : `${firstName} ${initial}.`
}
