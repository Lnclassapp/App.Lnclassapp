import { describe, expect, test } from "vitest"
import type { CopyInput } from "../../../src/assessment/dtos/copy-input.ts"
import { AnswerShuffle } from "../../../src/assessment/entities/answer-shuffle.ts"
import type { Question } from "../../../src/assessment/entities/question.ts"
import { StartSessionPolicy } from "../../../src/assessment/policies/start-session-policy.ts"
import { CheckExerciseOnSheet } from "../../../src/assessment/use-cases/check-exercise-on-sheet.ts"
import { Rollback } from "../../../src/assessment/use-cases/rollback.ts"
import { pausedFailure, type StartExerciseSessionInput } from "../../../src/assessment/use-cases/start-exercise-session.ts"
import type { Assignment } from "../../../src/classroom/entities/assignment.ts"
import type { ContentStatus } from "../../../src/shared/content-status.ts"
import { type Failure, failure, success } from "../../../src/shared/result.ts"
import {
  actor,
  assignment,
  assignments,
  codeOf,
  EXERCISE,
  exercise,
  FakeExercises,
  FakeTransaction,
  membership,
  memberships,
  okValue,
  only,
  question,
  refusal,
  session,
  student,
} from "../fakes.ts"

// prepare-interros-cahier, Lot C : « Vérifier ma réponse » ouvre une session neuve, rend la copie et la ferme dans une seule
// transaction ; la pause, l'archivage et un devoir à rendre la refusent sans rien écrire.
const SESSION_ID = 100
const OTHER = "AuTrE000000000"

/** Quatre propositions, la première juste. */
const build = (id: number, type = "single_choice"): Question =>
  question(
    id,
    type,
    [0, 1, 2, 3].map((rank) => [id * 10 + rank, `P${rank}`, rank === 0] as const),
  )

type Options = {
  someone?: typeof student
  answers?: unknown
  pending?: string[]
  questions?: Question[]
  status?: ContentStatus
  asked?: string
  /** L'assignation rendue, telle que postée. */
  handedIn?: string | null
  assigned?: Assignment[]
  classroomId?: number
  /** L'assignation que reçoit la session quand elle doit être rattachée. */
  attached?: number | null
  startFailure?: Failure
  submitFailure?: Failure
}

async function check({ someone = student, answers = {}, pending = [], questions = [build(1), build(2)], ...options }: Options = {}) {
  const { status = "published", asked = EXERCISE, handedIn = null, assigned = [], classroomId = 3, attached = 55 } = options
  const starts: StartExerciseSessionInput[] = []
  const copies: CopyInput[] = []
  const pendingReads: unknown[] = []
  const transaction = new FakeTransaction()
  const useCase = new CheckExerciseOnSheet({
    start: {
      call: async (input) => {
        starts.push(input)
        const classroomAssignmentId = input.attachAssignment ? attached : null
        return options.startFailure ?? success(session({ id: SESSION_ID, publicId: "sess100", classroomAssignmentId }))
      },
    },
    submit: {
      call: async ({ dto }) => {
        copies.push(dto)
        return options.submitFailure ?? success({ sessionPublicId: dto.sessionPublicId ?? "", alreadyClosed: false, closed: null })
      },
    },
    exercises: new FakeExercises(exercise(questions, { status })),
    policy: new StartSessionPolicy(),
    pending: {
      pendingExercisePublicIds: async (input) => {
        pendingReads.push(input)
        return new Set(input.exercisePublicIds.filter((id) => pending.includes(id)))
      },
    },
    assignments: assignments(...assigned),
    memberships: memberships(membership("active", classroomId)),
    transaction,
  })
  const result = await useCase.call({ actor: someone, exercisePublicId: asked, answers, assignmentPublicId: handedIn })
  return { result, starts, copies, pendingReads, transaction }
}

test("ouvre une session neuve (restart) puis rend la copie dans la même transaction", async () => {
  const { result, starts, copies, transaction } = await check({ answers: { "1": { display_order: ["0"] } } })
  expect(okValue(result).sessionPublicId).toBe("sess100")
  // Sans devoir donné, la copie n'est rattachée à aucune assignation (entraînement).
  expect(starts).toEqual([{ actor: student, exercisePublicId: EXERCISE, restart: true, attachAssignment: false }])
  expect(copies.map(({ sessionPublicId }) => sessionPublicId)).toEqual(["sess100"])
  expect(transaction.calls).toBe(1)
})

test("la pause (3 copies d'affilée) refuse sans rendre de copie et dit l'heure de reprise", async () => {
  const pause = pausedFailure(new Date("2026-10-30T10:50:00Z"))
  const { result, copies } = await check({ startFailure: pause })
  expect(refusal(result)).toEqual(["conflict", { base: ["paused"], resume_at: ["2026-10-30T10:50:00.000Z"] }])
  expect(copies).toEqual([])
})

test.each<[string, Options, unknown]>([
  ["un exercice absent", { asked: "InConnu0000000" }, ["not_found", {}]],
  ["un exercice archivé", { status: "archived" }, ["not_found", {}]],
  ["CA-17 : un exercice assigné et pas encore rendu", { pending: [EXERCISE] }, ["conflict", { base: ["assigned_pending"] }]],
])("%s est refusé sans ouvrir ni fermer de session", async (_, options, expected) => {
  const { result, starts, copies, transaction } = await check(options)
  expect(refusal(result)).toEqual(expected)
  expect([starts, copies, transaction.calls]).toEqual([[], [], 0])
})

test("un autre exercice à rendre ne gêne pas celui-ci", async () => {
  expect((await check({ pending: [OTHER] })).result.ok).toBe(true)
})

test("un acteur qui n'est pas élève est refusé sans interroger les devoirs", async () => {
  const { result, starts, pendingReads } = await check({ someone: actor("teacher") })
  expect(codeOf(result)).toBe("forbidden")
  expect([starts, pendingReads]).toEqual([[], []])
})

test("une copie refusée annule la session ouverte : l'échec remonte et la transaction est annulée", async () => {
  const { result, transaction } = await check({ submitFailure: failure("invalid", { base: ["invalid_copy"] }) })
  expect(refusal(result)).toEqual(["invalid", { base: ["invalid_copy"] }])
  expect(only(transaction.rolledBack)).toBeInstanceOf(Rollback)
})

describe("les indices de la feuille sont traduits vers l'ordre de la session", () => {
  test("QCM : la feuille poste le rang dans l'ordre des positions", async () => {
    const choice = build(1)
    const order = AnswerShuffle.for({ sessionId: SESSION_ID, questionId: 1, ids: choice.answerIds })
    const { copies } = await check({ questions: [choice], answers: { "1": { display_order: ["0"] } } })
    expect(only(copies).answers.get(1)?.displayOrder).toEqual([order.indexOf(10)])
  })

  test("ordre ou relier : du mélange de la feuille vers celui de la session", async () => {
    const ordering = build(1, "ordering")
    const { answerIds: ids, idsByPosition } = ordering
    const orderOf = (sessionId: number) => AnswerShuffle.for({ sessionId, questionId: 1, ids, avoid: idsByPosition })
    const sheet = orderOf(CheckExerciseOnSheet.SHEET_SEED)
    // L'élève remet les étapes dans le bon ordre, tel qu'il les voit sur la feuille.
    const posted = idsByPosition.map((id) => String(sheet.indexOf(id)))
    const { copies } = await check({ questions: [ordering], answers: { "1": { display_order: posted } } })
    const read = only(copies).answers.get(1)?.displayOrder ?? []
    expect(AnswerShuffle.pick(orderOf(SESSION_ID), read)).toEqual(idsByPosition)
  })

  test("un texte, une question inconnue et un indice illisible traversent tels quels", async () => {
    const answers = { "1": { response_text: "AC" }, "99": { display_order: ["0"] }, "2": { display_order: ["x"] } }
    const dto = only((await check({ answers })).copies)
    expect(dto.answers.get(1)?.responseText).toBe("AC")
    expect(dto.answers.get(99)?.displayOrder).toEqual([0])
    expect(dto.answers.get(2)?.displayOrder).toEqual([-1])
  })

  test("une copie qui n'est pas une liste de réponses est transmise telle quelle : la copie la refuse", async () => {
    expect(only((await check({ answers: "pas une liste" })).copies).isValid).toBe(false)
  })
})

// CA-16 : le rendu d'un devoir depuis « Ma classe ».
describe("« Rendre à l'enseignant »", () => {
  const handedIn = "AsSiGn00000001"

  test("l'assignation active de la classe de l'élève, qui porte l'exercice, reçoit la copie", async () => {
    const { result, starts, copies } = await check({ handedIn, assigned: [assignment()], pending: [EXERCISE] })
    expect(result.ok).toBe(true)
    expect(starts.map(({ attachAssignment }) => attachAssignment)).toEqual([true])
    expect(copies).toHaveLength(1)
  })

  const closed = ["conflict", { base: ["assignment_closed"] }]
  test.each<[string, Options, unknown]>([
    ["inconnue", { pending: [EXERCISE] }, ["forbidden", {}]],
    ["d'une autre classe", { assigned: [assignment()], classroomId: 4, pending: [EXERCISE] }, ["forbidden", {}]],
    ["d'un autre exercice", { assigned: [assignment({ key: OTHER })], pending: [EXERCISE] }, ["forbidden", {}]],
    ["archivée", { assigned: [assignment({ status: "archived" })], pending: [EXERCISE] }, closed],
    ["déjà rendue", { assigned: [assignment()] }, closed],
  ])("une assignation %s est refusée sans session", async (_, options, expected) => {
    const { result, starts, copies } = await check({ handedIn, ...options })
    expect(refusal(result)).toEqual(expected)
    expect([starts, copies]).toEqual([[], []])
  })

  test("le devoir retiré entre la vérification et l'ouverture : la session non rattachée annule tout", async () => {
    const { result, copies, transaction } = await check({ handedIn, assigned: [assignment()], pending: [EXERCISE], attached: null })
    expect(refusal(result)).toEqual(closed)
    expect(copies).toEqual([])
    expect(only(transaction.rolledBack)).toBeInstanceOf(Rollback)
  })
})

// La requête qui prépare les feuilles mélange avec la même graine (PrepareSheetsQuery::SHEET_SEED).
test("la graine de la feuille est 0, que n'utilise aucune session", () => expect(CheckExerciseOnSheet.SHEET_SEED).toBe(0))
