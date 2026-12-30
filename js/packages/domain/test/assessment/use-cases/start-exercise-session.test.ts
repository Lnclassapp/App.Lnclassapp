import { describe, expect, test } from "vitest"
import type { ExerciseSession } from "../../../src/assessment/entities/exercise-session.ts"
import { StartSessionPolicy } from "../../../src/assessment/policies/start-session-policy.ts"
import { StartExerciseSession, type StartExerciseSessionInput } from "../../../src/assessment/use-cases/start-exercise-session.ts"
import type { Assignment } from "../../../src/classroom/entities/assignment.ts"
import type { Membership } from "../../../src/classroom/entities/membership.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  access,
  actor,
  assignment,
  assignments,
  codeOf,
  EXERCISE,
  exercise,
  FakeEventLog,
  FakeExercises,
  FakeGaps,
  FakeSessions,
  FakeTransaction,
  gap,
  membership,
  memberships,
  okValue,
  only,
  question,
  refusal,
  secondsAfter,
  session,
  student,
} from "../fakes.ts"

// AS-07, AS-08 (ADR-0028, ADR-0043, ADR-0048, ADR-0054) : tout exercice publié se démarre, assigné ou non ; une session ouverte
// se reprend ; « Recommencer » l'abandonne ; une lacune en attente fait une remédiation.
const NOW = new Date("2026-12-02T12:00:00Z")
const minutes = (count: number) => secondsAfter(NOW, count * 60)
const questions = [1, 2, 3].map((id) => question(id, "true_false", [[1, "Vrai", true]]))
const published = exercise(questions)
const old = (id: number, fields: Parameters<typeof session>[0] = {}) =>
  session({ id, publicId: `old${id}`, answeredCount: 1, startedAt: minutes(-60), ...fields })

type Options = {
  sessions?: ExerciseSession[]
  exercises?: (typeof published)[]
  pending?: ReturnType<typeof gap>
  member?: Membership | null
  assigned?: Assignment[]
  now?: Date
  status?: Parameters<typeof access>[0]
  log?: FakeEventLog | null
}

function setup({
  sessions = [],
  exercises = [published],
  pending,
  member = null,
  assigned = [],
  now = NOW,
  status,
  log = null,
}: Options = {}) {
  const store = new FakeSessions(...sessions)
  const transaction = new FakeTransaction()
  const useCase = new StartExerciseSession({
    exercises: new FakeExercises(...exercises),
    sessions: store,
    gaps: new FakeGaps(pending),
    memberships: memberships(member),
    assignments: assignments(...assigned),
    policy: new StartSessionPolicy(),
    transaction,
    clock: fixedClock(now),
    access: access(status),
    eventLog: log,
  })
  const start = (input: Partial<StartExerciseSessionInput> = {}) => useCase.call({ actor: student, exercisePublicId: EXERCISE, ...input })
  return { sessions: store, transaction, start }
}

describe("l'accès", () => {
  test("un élève bloqué ne démarre rien : locked, aucune session écrite", async () => {
    const { sessions, transaction, start } = setup({ status: "blocked" })
    expect(refusal(await start())).toEqual(["locked", { base: ["subscription_required"] }])
    expect(sessions.rows).toEqual([])
    expect(transaction.calls).toBe(0)
  })

  test("un élève bloqué ne reprend ni ne recommence une copie ouverte", async () => {
    const { sessions, start } = setup({ status: "blocked", sessions: [old(1)] })
    for (const restart of [true, false]) expect(codeOf(await start({ restart }))).toBe("locked")
    expect(only(sessions.rows).status).toBe("started")
  })

  test.each(["free", "subscribed"] as const)("un élève %s démarre", async (status) => {
    expect((await setup({ status }).start()).ok).toBe(true)
  })

  test("un enseignant, l'équipe ou un visiteur ne démarre pas de session : rien n'est créé", async () => {
    const { sessions, start } = setup()
    for (const someone of [actor("teacher"), actor("team"), null]) expect(codeOf(await start({ actor: someone }))).toBe("forbidden")
    expect(sessions.rows).toEqual([])
  })

  test.each([
    ["un brouillon", [exercise(questions, { status: "draft" })]],
    ["un exercice publié dans une fiche en brouillon", [exercise(questions, { parentsPublished: false })]],
    ["un exercice inconnu", []],
  ])("%s est introuvable, rien n'est créé", async (_, exercises) => {
    const { sessions, transaction, start } = setup({ exercises })
    expect(refusal(await start())).toEqual(["not_found", {}])
    expect(sessions.rows).toEqual([])
    expect(transaction.calls).toBe(0)
  })
})

describe("la session ouverte", () => {
  test("un exercice non assigné se démarre : nombre de questions figé, rattachée à rien", async () => {
    const { sessions, transaction, start } = setup()
    const started = okValue(await start())
    expect(only(sessions.rows)).toBe(started)
    expect(started).toMatchObject({
      studentId: 7,
      exerciseId: 40,
      status: "started",
      questionCount: 3,
      answeredCount: 0,
      correctCount: 0,
      progressPercent: 0,
      kind: "standard",
      knowledgeGapId: null,
      classroomAssignmentId: null,
      scorePercent: null,
      startedAt: NOW,
    })
    expect(transaction.calls).toBe(1)
  })

  test.each<[string, Options, boolean, number | null]>([
    ["assigné à la classe principale active : rattachée", { member: membership(), assigned: [assignment()] }, true, 55],
    ["copie d'entraînement refaite après le rendu : rattachée à rien", { member: membership(), assigned: [assignment()] }, false, null],
    ["assignation retirée", { member: membership(), assigned: [assignment({ status: "archived" })] }, true, null],
    ["assignation d'un autre exercice", { member: membership(), assigned: [assignment({ exerciseId: 41 })] }, true, null],
    ["classe archivée", { member: membership("archived"), assigned: [assignment()] }, true, null],
  ])("%s", async (_, options, attachAssignment, id) => {
    expect(okValue(await setup(options).start({ attachAssignment })).classroomAssignmentId).toBe(id)
  })

  test("une session ouverte est reprise telle quelle, rien n'est créé", async () => {
    const open = old(5)
    const { sessions, start } = setup({ sessions: [open] })
    expect(okValue(await start())).toBe(open)
    expect(sessions.rows).toEqual([open])
  })

  test("une session terminée ou abandonnée ne se reprend pas : une nouvelle commence", async () => {
    const { sessions, start } = setup({ sessions: [old(5, { status: "completed" }), old(6, { status: "abandoned" })] })
    const started = okValue(await start())
    expect(sessions.rows).toHaveLength(3)
    expect(started.status).toBe("started")
    expect([5, 6]).not.toContain(started.id)
  })

  test("Recommencer abandonne la session ouverte et en ouvre une nouvelle", async () => {
    const { sessions, start } = setup({ sessions: [old(5)] })
    const started = okValue(await start({ restart: true }))
    expect(sessions.rows.map(({ status, answeredCount }) => [status, answeredCount])).toEqual([
      ["abandoned", 1],
      ["started", 0],
    ])
    expect(sessions.rows[1]).toBe(started)
  })

  test("Recommencer sans session ouverte démarre simplement", async () => {
    const { sessions, start } = setup()
    await start({ restart: true })
    expect(sessions.rows.map(({ status }) => status)).toEqual(["started"])
  })

  test("une lacune en attente fait une session de remédiation ; résolue, elle ne change rien", async () => {
    expect(okValue(await setup({ pending: gap() }).start())).toMatchObject({ kind: "remediation", knowledgeGapId: 70 })
    expect(okValue(await setup({ pending: gap({ status: "remediated" }) }).start())).toMatchObject({
      kind: "standard",
      knowledgeGapId: null,
    })
  })
})

// ADR-0115 : 3 copies d'affilée, puis 30 minutes de pause.
describe("la pause", () => {
  const finished = (id: number, at: Date, fields: Parameters<typeof old>[1] = {}) =>
    old(id, { status: "completed", completedAt: at, ...fields })
  /** Reprise 50 minutes après la première. */
  const streak = [finished(1, NOW), finished(2, minutes(10)), finished(3, minutes(20))]

  test("CA-29 : en pause, aucune copie n'est créée et l'heure de reprise est rendue", async () => {
    const { sessions, start } = setup({ sessions: streak, now: minutes(49) })
    expect(refusal(await start())).toEqual(["conflict", { base: ["paused"], resume_at: [minutes(50).toISOString()] }])
    expect(sessions.rows).toHaveLength(3)
  })

  test("CA-29 : elle refuse aussi Recommencer, sans abandonner la copie ouverte ; la reprendre reste permis", async () => {
    const open = old(9)
    const { sessions, start } = setup({ sessions: [...streak, open], now: minutes(49) })
    expect(codeOf(await start({ restart: true }))).toBe("conflict")
    expect(sessions.rows.at(-1)?.status).toBe("started")
    expect(okValue(await start())).toBe(open)
  })

  test.each<[string, ExerciseSession[], number]>([
    ["CA-30 : à l'heure de reprise une copie s'ouvre", streak, 50],
    ["CA-31 : 3 copies non d'affilée, pas de pause", [finished(1, NOW), finished(2, minutes(40)), finished(3, minutes(50))], 55],
    ["CA-32 : une abandonnée ne compte pas", [...streak.slice(0, 2), finished(3, minutes(15), { status: "abandoned" })], 16],
  ])("%s", async (_, sessions, at) => {
    expect((await setup({ sessions, now: minutes(at) }).start()).ok).toBe(true)
  })

  test("CA-33 : toutes les sortes comptent, mais seulement pour cet exercice", async () => {
    const sessions = [
      finished(1, NOW),
      finished(2, minutes(10), { kind: "remediation" }),
      finished(3, minutes(20), { classroomAssignmentId: 55 }),
    ]
    const exercises = [published, exercise(questions, { id: 41, publicId: "ExErCiCe000041" })]
    const { start } = setup({ sessions, exercises, now: minutes(21) })
    expect(codeOf(await start())).toBe("conflict")
    expect((await start({ exercisePublicId: "ExErCiCe000041" })).ok).toBe(true)
  })
})

// Chantier dashboard-aarrr, Lot A : ouvrir une séance écrit exercise_started ; la reprendre ou échouer n'écrit rien.
describe("les événements", () => {
  const pupil = actor("student", { schoolId: 3 })
  async function logged(options: Options = {}, restart = false) {
    const log = new FakeEventLog()
    const result = await setup({ member: membership(), log, ...options }).start({ actor: pupil, restart })
    return { log, result }
  }

  test("ouvrir une séance écrit un exercise_started avec sa clé de séance", async () => {
    const started = only((await logged()).log.named("exercise_started"))
    expect(started).toMatchObject({ userId: 7, role: "student", schoolId: 3, classroomId: 3, dedupKey: "start:new0" })
    expect(started.properties).toEqual({ exercise_id: 40, assigned: false, kind: "standard" })
  })

  test("sans séance ouverte, aucun exercise_abandoned ; reprendre une séance n'écrit rien", async () => {
    expect((await logged()).log.named("exercise_abandoned")).toEqual([])
    expect((await logged({ sessions: [old(1)] })).log.events).toEqual([])
  })

  // ADR-0154 §4.1 : le passage d'une séance à abandoned écrit exercise_abandoned.
  test("recommencer écrit l'abandon, avec les réponses données et le devoir, puis un exercise_started", async () => {
    const { log } = await logged({ sessions: [old(1, { answeredCount: 2, classroomAssignmentId: 9 })] }, true)
    const abandoned = only(log.named("exercise_abandoned"))
    expect(abandoned).toMatchObject({ userId: 7, role: "student", schoolId: 3, classroomId: 3, dedupKey: "abandon:old1" })
    expect(abandoned.properties).toEqual({ exercise_id: 40, answered: 2, assigned: true })
    expect(log.named("exercise_started")).toHaveLength(1)
  })

  test("un élève sans classe principale écrit ses événements sans classe", async () => {
    const { log } = await logged({ sessions: [old(1)], member: null }, true)
    expect(log.events.map(({ name, classroomId }) => [name, classroomId])).toEqual([
      ["exercise_abandoned", null],
      ["exercise_started", null],
    ])
  })

  test("un élève bloqué n'écrit rien", async () => {
    const { log, result } = await logged({ status: "blocked" })
    expect(codeOf(result)).toBe("locked")
    expect(log.events).toEqual([])
  })

  test("une panne du journal ne casse pas le démarrage ; sans journal, démarrer et recommencer réussissent", async () => {
    const log = new FakeEventLog()
    log.failNext = true
    expect((await logged({ log })).result.ok).toBe(true)
    expect((await logged({ log: null })).result.ok).toBe(true)
    expect((await logged({ log: null, sessions: [old(1)] }, true)).result.ok).toBe(true)
  })
})
