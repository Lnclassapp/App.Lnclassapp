import { beforeEach, expect, it } from "vitest"
import { StudyRoomWindow } from "../../../src/classroom/entities/study-room-window.ts"
import type { StudyRoomCopyState } from "../../../src/classroom/ports/study-room-copy-repository-port.ts"
import { SaveStudyRoomCopy } from "../../../src/classroom/use-cases/save-study-room-copy.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { codeOf, unwrap } from "../fakes.ts"

const STARTS = new Date("2026-12-08T10:00:00Z")
const after = (seconds: number) => new Date(STARTS.getTime() + seconds * 1000)
const ENDS = after(1800)
const STATE: StudyRoomCopyState = {
  window: new StudyRoomWindow({ startsAt: STARTS, endsAt: ENDS }),
  participant: true,
  closed: false,
  revision: 2,
  questionKeys: ["q1", "q2", "q3"],
}

let stored: unknown[]
beforeEach(() => {
  stored = []
})
type Options = { at?: Date; state?: Partial<StudyRoomCopyState> | null; revision?: unknown; answers?: unknown }
const save = ({ at = after(60), state = {}, revision = 3, answers = { q1: "réponse" } }: Options = {}) =>
  new SaveStudyRoomCopy({
    policy: ({ participant }) => participant,
    copies: {
      locked: async (_, block) => block(state && { ...STATE, ...state }),
      async store(input) {
        stored.push(input)
      },
    },
    clock: fixedClock(at),
  }).call({ sessionId: 1, studentId: 2, revision, answers })

it("accepte au début exact et une seconde avant l'échéance", async () => {
  for (const at of [STARTS, after(1799)]) expect(unwrap(await save({ at }))).toEqual({ stored: true, revision: 3 })
  const copy = { sessionId: 1, studentId: 2, revision: 3, answers: { q1: "réponse" } }
  expect(stored).toEqual([
    { ...copy, at: STARTS },
    { ...copy, at: after(1799) },
  ])
})

it.each([
  { cas: "à l'échéance exacte, même sans clôture", options: { at: ENDS }, code: "expired" },
  { cas: "avant le début", options: { at: after(-1) }, code: "expired" },
  { cas: "séance close", options: { state: { closed: true } }, code: "expired" },
  { cas: "élève retiré ou jamais inscrit", options: { state: { participant: false } }, code: "forbidden" },
  { cas: "séance inconnue", options: { state: null }, code: "not_found" },
  { cas: "question inconnue", options: { answers: { q9: "x" } }, code: "invalid" },
  { cas: "réponse d'un autre type", options: { answers: { q1: 12 } }, code: "invalid" },
  { cas: "réponse trop longue", options: { answers: { q1: "x".repeat(2_001) } }, code: "invalid" },
  { cas: "révision négative", options: { revision: -1 }, code: "invalid" },
  { cas: "révision plus grande que la colonne", options: { revision: 2_147_483_648 }, code: "invalid" },
  { cas: "révision en texte", options: { revision: "3" }, code: "invalid" },
  { cas: "réponses en liste", options: { answers: [] }, code: "invalid" },
  { cas: "trop de choix", options: { answers: { q1: Array(21).fill("o") } }, code: "invalid" },
])("refuse sans rien garder : $cas", async ({ options, code }) => {
  expect(codeOf(await save(options))).toBe(code)
  expect(stored).toEqual([])
})

it("une révision ancienne ou égale ne remplace jamais une plus récente, sans erreur", async () => {
  for (const revision of [5, 4]) {
    expect(unwrap(await save({ revision, state: { revision: 5 } }))).toEqual({ stored: false, revision: 5 })
  }
  expect(stored).toEqual([])
})

it("accepte les trois formes de réponse", async () => {
  const answers = { q1: "texte", q2: ["o1", "o2"], q3: { o1: "o2" } }
  unwrap(await save({ answers }))
  expect(stored).toMatchObject([{ answers }])
})
