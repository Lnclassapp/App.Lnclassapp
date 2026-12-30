import { expect, it } from "vitest"
import type { StudyRoomViewer } from "../../../src/classroom/entities/study-room-viewer.ts"
import { StudyRoomWindow } from "../../../src/classroom/entities/study-room-window.ts"
import { StudyRoomResultsPolicy } from "../../../src/classroom/policies/study-room-results-policy.ts"
import type {
  StudyRoomCopyRow,
  StudyRoomGradeRow,
  StudyRoomLoaded,
  StudyRoomResultsRepositoryPort,
  StudyRoomResultsState,
} from "../../../src/classroom/ports/study-room-results-repository-port.ts"
import { GradeStudyRoomCopy } from "../../../src/classroom/use-cases/grade-study-room-copy.ts"
import { PublishStudyRoomAnswerKey } from "../../../src/classroom/use-cases/publish-study-room-answer-key.ts"
import { ReadStudyRoomResults } from "../../../src/classroom/use-cases/read-study-room-results.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, unwrap } from "../fakes.ts"

const STARTS = new Date("2026-12-08T10:00:00Z")
const ENDS = new Date("2026-12-08T10:30:00Z")
const BEFORE = new Date("2026-12-08T10:29:59Z")
const LATE = new Date("2027-09-01T00:00:00Z")
const NOTHING: StudyRoomLoaded = { questions: [], corrections: {}, copies: [], keyEntries: {}, grades: new Map() }

const viewer = (fields: Partial<StudyRoomViewer> = {}): StudyRoomViewer => ({
  userId: null,
  invitationId: null,
  student: false,
  grader: false,
  ...fields,
})
const student = (userId: number) => viewer({ userId, student: true })
const TEACHER = viewer({ userId: 1, grader: true })

const state = (fields: Partial<StudyRoomResultsState> = {}): StudyRoomResultsState => ({
  window: new StudyRoomWindow({ startsAt: STARTS, endsAt: ENDS }),
  participation: "none",
  organizerId: 9,
  organizerInvitationId: null,
  subject: true,
  automatic: false,
  keyPublished: false,
  targetEnrolled: true,
  questionKeys: ["q1"],
  ...fields,
})
const copy = (studentId: number, publicId: string, firstName: string, lastName: string, answers = {}): StudyRoomCopyRow => ({
  studentId,
  publicId,
  firstName,
  lastName,
  answers,
})
const graded = (mark: number | null, questionPoints: Record<string, number>, comment: string | null = null): StudyRoomGradeRow => ({
  mark,
  questionPoints,
  comment,
})

class FakeResults implements StudyRoomResultsRepositoryPort {
  readonly loads: boolean[] = []
  readonly published: unknown[] = []
  readonly graded: unknown[][] = []
  readonly #state: StudyRoomResultsState | null
  readonly #loaded: Partial<StudyRoomLoaded>
  constructor(current: StudyRoomResultsState | null, loaded: Partial<StudyRoomLoaded> = {}) {
    this.#state = current
    this.#loaded = loaded
  }

  state = async () => this.#state
  locked = async <T>(_: unknown, block: (state: StudyRoomResultsState | null) => Promise<T>) => block(this.#state)
  async load({ corrections }: { corrections: boolean }) {
    this.loads.push(corrections)
    return { ...NOTHING, ...this.#loaded }
  }
  async publishKey({ entries }: { entries: unknown }) {
    this.published.push(entries)
  }
  async storeGrade({ mark, questionPoints, comment }: { mark: unknown; questionPoints: unknown; comment: unknown }) {
    this.graded.push([mark, questionPoints, comment])
  }
}

const deps = (results: FakeResults, at: Date) => ({ policy: StudyRoomResultsPolicy.read, results, clock: fixedClock(at) })
type Options = { by?: StudyRoomViewer; at?: Date }
const read = (results: FakeResults, { by = TEACHER, at = ENDS }: Options = {}) =>
  new ReadStudyRoomResults(deps(results, at)).call({ sessionId: 1, viewer: by })
const publish = (results: FakeResults, { by = TEACHER, at = ENDS, entries = { q1: "Corrigé" } }: Options & { entries?: unknown } = {}) =>
  new PublishStudyRoomAnswerKey(deps(results, at)).call({ sessionId: 1, viewer: by, entries })
const grade = (
  results: FakeResults,
  { by = TEACHER, at = ENDS, marks = { q1: "correct" }, comment = "" }: Options & { marks?: unknown; comment?: string } = {},
) => new GradeStudyRoomCopy(deps(results, at)).call({ sessionId: 1, viewer: by, studentId: 5, marks, comment })
/** Le code rendu par la lecture, la publication et la note. */
const codes = async (results: FakeResults, options: Options = {}) => [
  codeOf(await read(results, options)),
  codeOf(await publish(results, options)),
  codeOf(await grade(results, options)),
]
const thrice = (code: string) => [code, code, code]

it("une séance absente ou jamais ouverte est introuvable pour les trois cas d'usage", async () => {
  for (const missing of [null, state({ subject: false })]) {
    const results = new FakeResults(missing)
    expect(await codes(results)).toEqual(thrice("not_found"))
    expect(results.loads).toEqual([])
  }
})

it("rien n'est lu avant l'échéance, ni après la fin de la conservation", async () => {
  const results = new FakeResults(state())
  expect(await codes(results, { at: BEFORE })).toEqual(thrice("unavailable"))
  expect(await codes(results, { at: LATE })).toEqual(thrice("expired"))
  expect(results.loads).toEqual([])
})

it("un élève retiré de la séance ne lit, ne publie et ne note rien ; un visiteur sans droit non plus", async () => {
  const results = new FakeResults(state({ participation: "removed", organizerId: 2 }))
  expect(await codes(results, { by: student(2) })).toEqual(thrice("forbidden"))
  expect(codeOf(await read(results, { by: viewer() }))).toBe("forbidden")
})

it("un organisateur absent publie le corrigé, sans noter ; un professeur invité sans droit de noter ne publie pas", async () => {
  const results = new FakeResults(state())
  unwrap(await publish(results, { by: student(9) }))
  expect(results.published).toEqual([{ q1: "Corrigé" }])
  expect(codeOf(await grade(results, { by: student(9) }))).toBe("forbidden")
  const invited = new FakeResults(state({ organizerInvitationId: 4 }))
  expect(codeOf(await publish(invited, { by: viewer({ invitationId: 4 }) }))).toBe("forbidden")
})

it("le corrigé se publie une fois, nettoyé, et jamais sur un sujet corrigé seul", async () => {
  expect(codeOf(await publish(new FakeResults(state({ keyPublished: true }))))).toBe("conflict")
  expect(codeOf(await publish(new FakeResults(state({ automatic: true }))))).toBe("forbidden")
  const results = new FakeResults(state())
  for (const entries of [null, "texte", { q9: "x" }, { q1: 3 }, { q1: "x".repeat(2001) }, { q1: " " }, {}]) {
    expect(codeOf(await publish(results, { entries })), JSON.stringify(entries)).toBe("invalid")
  }
  unwrap(await publish(results, { entries: { q1: "  Corrigé  " } }))
  expect(results.published).toEqual([{ q1: "Corrigé" }])
})

it("une note demande un élève inscrit, et une marque juste ou fausse par question ou une appréciation", async () => {
  expect(codeOf(await grade(new FakeResults(state({ targetEnrolled: false }))))).toBe("not_found")
  const results = new FakeResults(state({ questionKeys: ["q1", "q2"] }))
  const refusals: [unknown, string][] = [
    [{ q1: "maybe" }, ""],
    [{ q9: "correct" }, ""],
    [{}, ""],
    [{ q1: "" }, " "],
    [{ q1: "correct" }, "x".repeat(1001)],
    [null, ""],
    ["texte", ""],
  ]
  for (const [marks, comment] of refusals) {
    expect(codeOf(await grade(results, { marks, comment })), JSON.stringify(marks)).toBe("invalid")
  }
  unwrap(await grade(results, { marks: { q1: "correct", q2: "wrong" }, comment: " Bien " }))
  unwrap(await grade(results, { marks: { q1: "", q2: "" }, comment: "Seulement" }))
  unwrap(await grade(results, { marks: { q1: "", q2: "correct" } }))
  unwrap(await grade(results, { marks: { q1: "wrong" } }))
  expect(results.graded).toEqual([
    [10, { q1: 10, q2: 0 }, "Bien"],
    [null, null, "Seulement"],
    [10, { q2: 10 }, null],
    [0, { q1: 0 }, null],
  ])
})

it("les vingt points se partagent entre les questions ; un sujet de leçon ne se marque jamais à la main", async () => {
  const three = new FakeResults(state({ questionKeys: ["q1", "q2", "q3"] }))
  unwrap(await grade(three, { marks: { q1: "correct", q2: "correct", q3: "correct" } }))
  expect(three.graded).toEqual([[20, { q1: 6.5, q2: 6.5, q3: 7 }, null]])
  const automatic = new FakeResults(state({ automatic: true }))
  expect(codeOf(await grade(automatic))).toBe("invalid")
  expect(codeOf(await grade(automatic, { marks: {} }))).toBe("invalid")
  unwrap(await grade(automatic, { marks: {}, comment: "Revois la leçon" }))
  expect(automatic.graded).toEqual([[null, null, "Revois la leçon"]])
})

it.each([
  { cas: "correcteur, sujet corrigé seul", by: TEACHER, fields: { automatic: true }, corrections: true },
  { cas: "élève inscrit, sujet libre", by: student(2), fields: { participation: "enrolled" as const }, corrections: false },
  { cas: "élève absent, sujet libre", by: student(3), fields: {}, corrections: false },
])("les corrections ne se chargent que pour un sujet corrigé seul : $cas", async ({ by, fields, corrections }) => {
  const results = new FakeResults(state(fields))
  unwrap(await read(results, { by }))
  expect(results.loads).toEqual([corrections])
})

it("les homonymes sont numérotés par identifiant public, jamais allongés ; le correcteur garde les noms entiers", async () => {
  const copies = [
    copy(10, "p3", "Bintou", "Doumbia"),
    copy(11, "p1", "Bintou", "Diallo"),
    copy(12, "p2", "Moussa", "Traoré"),
    copy(13, "p5", "Fatou", "Bamba"),
    copy(14, "p4", "Fatou", "Bamba"),
    copy(15, "p6", "Ali", ""),
    copy(2, "p0", "Bintou", "Dosso"),
  ]
  const names = async (fields: Partial<StudyRoomResultsState>, by: StudyRoomViewer) => {
    const view = unwrap(await read(new FakeResults(state({ questionKeys: [], ...fields }), { copies }), { by }))
    return Object.fromEntries(view.copies.map(({ studentPublicId, name }) => [studentPublicId, name]))
  }
  expect(await names({ participation: "enrolled" }, student(2))).toEqual({
    p0: "Bintou",
    p1: "Bintou D. 1",
    p3: "Bintou D. 2",
    p2: "Moussa T.",
    p4: "Fatou B. 1",
    p5: "Fatou B. 2",
    p6: "Ali",
  })
  expect(await names({}, TEACHER)).toMatchObject({ p3: "Bintou Doumbia", p4: "Fatou Bamba" })
})

it("un élève lit ses verdicts, ses points et son appréciation, le classement de tous et le nom court des autres", async () => {
  const options = [{ id: "o1", text: "A" }]
  const results = new FakeResults(state({ participation: "enrolled", automatic: true }), {
    questions: [
      { key: "q1", input: "choice_one", options },
      { key: "q2", input: "long_text" },
      { key: "q3", input: "choice_one", options },
    ],
    corrections: { q1: { correct: ["o1"] }, q3: { correct: ["o1"] } },
    copies: [copy(2, "me", "Awa", "Koné", { q1: "o1", q3: "o2" }), copy(3, "peer", "Bintou", "Traoré", { q1: "o2", q3: "o2" })],
    grades: new Map([
      [2, graded(15, {}, "Bien")],
      [3, graded(null, {}, "Privé")],
    ]),
  })
  const view = unwrap(await read(results, { by: student(2) }))
  expect(view.copies).toMatchObject([
    { name: "Awa", own: true, mark: 10, comment: "Bien" },
    { name: "Bintou T.", own: false, mark: 0, comment: null },
  ])
  expect(view.copies.map(({ verdicts, points }) => [verdicts, points])).toEqual([
    [
      { q1: "correct", q3: "wrong" },
      { q1: 10, q3: 0 },
    ],
    [{}, {}],
  ])
  expect(view.scale).toEqual({ q1: 10, q3: 10 })
  expect([view.canRank, view.canPublish]).toEqual([true, false])
  expect(view.ranking).toEqual([
    { rank: 1, name: "Awa", mark: 10, own: true },
    { rank: 2, name: "Bintou T.", mark: 0, own: false },
  ])
  expect(view.key).toEqual({ kind: "automatic", entries: { q1: { text: "A" }, q3: { text: "A" } } })

  const full = unwrap(await read(results))
  expect(full.copies.map(({ name, verdicts, comment }) => [name, verdicts.q1, comment])).toEqual([
    ["Awa Koné", "correct", "Bien"],
    ["Bintou Traoré", "wrong", "Privé"],
  ])
  expect(full.ranking.map(({ name }) => name)).toEqual(["Awa Koné", "Bintou Traoré"])
})

it("un sujet libre classe les notes des correcteurs, copies non notées en dernier ; verdicts et points au seul auteur", async () => {
  const results = new FakeResults(state({ participation: "enrolled", questionKeys: ["q1", "q2"] }), {
    questions: [
      { key: "q1", input: "long_text" },
      { key: "q2", input: "long_text" },
    ],
    copies: [copy(2, "me", "Awa", "Koné"), copy(3, "peer", "Bintou", "Traoré"), copy(4, "third", "Kofi", "Yao")],
    grades: new Map([
      [2, graded(10, { q1: 10, q2: 0 })],
      [3, graded(20, { q1: 10, q2: 10 })],
    ]),
  })
  const view = unwrap(await read(results, { by: student(2) }))
  expect(view.scale).toEqual({ q1: 10, q2: 10 })
  expect(view.copies.map(({ verdicts }) => verdicts)).toEqual([{ q1: "correct", q2: "wrong" }, {}, {}])
  expect(view.copies.map(({ points }) => points)).toEqual([{ q1: 10, q2: 0 }, {}, {}])
  expect(view.ranking.map(({ rank, name, mark }) => [rank, name, mark])).toEqual([
    [1, "Bintou T.", 20],
    [2, "Awa", 10],
    [null, "Kofi Y.", null],
  ])
})

it("un membre absent lit le classement et lui-même à zéro, jamais les copies ; un élève retiré ne lit rien", async () => {
  const loaded = {
    questions: [{ key: "q1", input: "long_text" }],
    copies: [copy(2, "peer", "Bintou", "Traoré", { q1: "secret" })],
    grades: new Map([[2, graded(20, { q1: 20 }, "Privé")]]),
  }
  const seen = (participation: StudyRoomResultsState["participation"], by: StudyRoomViewer) =>
    read(new FakeResults(state({ participation }), loaded), { by })
  const view = unwrap(await seen("none", student(3)))
  expect([view.canRank, view.canReadCopies, view.copies]).toEqual([true, false, []])
  expect(view.ranking).toEqual([
    { rank: 1, name: "Bintou T.", mark: 20, own: false },
    { rank: 2, name: "", mark: 0, own: true },
  ])
  expect(codeOf(await seen("removed", student(2)))).toBe("forbidden")
  expect(unwrap(await seen("enrolled", student(2))).ranking).toHaveLength(1)
  expect(unwrap(await seen("none", TEACHER)).ranking).toHaveLength(1)
})

it("un corrigé manuel n'est lu qu'une fois publié", async () => {
  const loaded = { questions: [{ key: "q1", input: "long_text" }], keyEntries: { q1: "Corrigé" } }
  const key = async (keyPublished: boolean) => unwrap(await read(new FakeResults(state({ keyPublished }), loaded))).key
  expect(await key(false)).toEqual({ kind: "pending", entries: {} })
  expect(await key(true)).toEqual({ kind: "manual", entries: { q1: { text: "Corrigé" } } })
})
