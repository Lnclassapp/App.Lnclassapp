import { describe, expect, test } from "vitest"
import { Event } from "../../../src/analytics/entities/event.ts"
import type { ExerciseSessionFields } from "../../../src/assessment/entities/exercise-session.ts"
import type { BadgeLevel } from "../../../src/assessment/entities/grading.ts"
import type { KnowledgeGap } from "../../../src/assessment/entities/knowledge-gap.ts"
import type { Question } from "../../../src/assessment/entities/question.ts"
import { QuestionAttempt, type QuestionAttemptFields } from "../../../src/assessment/entities/question-attempt.ts"
import { SubmitAttemptPolicy } from "../../../src/assessment/policies/submit-attempt-policy.ts"
import { CloseExerciseSession } from "../../../src/assessment/use-cases/close-exercise-session.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  codeOf,
  EXERCISE_ID,
  exercise,
  FakeBadges,
  FakeEventLog,
  FakeExercises,
  FakeGaps,
  FakePushPass,
  FakeSessions,
  FakeTransaction,
  gap,
  membership,
  memberships,
  okValue,
  only,
  question,
  secondsAfter,
  session,
  student,
} from "../fakes.ts"

// AS-11 (ADR-0033, ADR-0043, ADR-0054) : la clôture recalcule le score depuis les tentatives, monte le badge vers un palier
// strictement supérieur seulement, et ouvre, compte ou résout la lacune de la fiche.
const NOW = new Date("2026-12-02T12:00:00Z")
const badge = (level: BadgeLevel) => ({ studentId: 7, exerciseId: EXERCISE_ID, sessionId: 1, level, awardedAt: secondsAfter(NOW, -86_400) })

const attempt = (questionId: number, correct: boolean, fields: Partial<QuestionAttemptFields> = {}) =>
  new QuestionAttempt({ sessionId: 5, questionId, selectedAnswerIds: [1], correct, answeredAt: NOW, ...fields })
const blank = (questionId: number) => attempt(questionId, false, { selectedAnswerIds: [], unanswered: true })
const list = <T>(count: number, build: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => build(index))
const auto = (id: number, points = 1, type = "single_choice"): Question => question(id, type, [], { points })

type Options = {
  /** Bonnes réponses, sur total. */
  correct?: number
  total?: number
  questions?: Question[]
  attempts?: QuestionAttempt[]
  someone?: typeof student
  current?: BadgeLevel
  pending?: KnowledgeGap
  essentialId?: number | null
  fields?: Partial<ExerciseSessionFields>
  log?: FakeEventLog | null
  classrooms?: ReturnType<typeof memberships> | null
}

function setup({
  correct = 0,
  total = 100,
  someone = student,
  essentialId = 9,
  fields = {},
  log = null,
  classrooms = null,
  ...options
}: Options) {
  const { questions = list(total, (id) => auto(id)), attempts = list(total, (id) => attempt(id, id < correct)) } = options
  const open = session({ questionCount: total, startedAt: secondsAfter(NOW, -360), ...fields })
  const sessions = new FakeSessions(open)
  // Une tentative d'une autre session, qui ne doit pas compter.
  sessions.given.push(...attempts, attempt(1, true, { sessionId: 6 }))
  const badges = new FakeBadges(options.current ? badge(options.current) : null)
  const gaps = new FakeGaps(options.pending)
  const transaction = new FakeTransaction()
  const pushPass = new FakePushPass()
  const useCase = new CloseExerciseSession({
    sessions,
    badges,
    gaps,
    transaction,
    pushPass,
    exercises: new FakeExercises(exercise(questions)),
    policy: new SubmitAttemptPolicy(),
    clock: fixedClock(NOW),
    eventLog: log,
    memberships: classrooms,
  })
  const close = () => useCase.call({ actor: someone, session: open, essentialId })
  return { sessions, badges, gaps, transaction, pushPass, close }
}
const closed = async (options: Options) => okValue(await setup(options).close())

describe("le score", () => {
  test("il est en points : 4 points sur 6 donnent 66 %", async () => {
    const questions = [auto(0, 1), auto(1, 2), auto(2, 3)]
    const { sessions, close } = setup({ total: 3, questions, attempts: [attempt(0, true), attempt(1, false), attempt(2, true)] })
    expect(okValue(await close())).toMatchObject({ scorePercent: 66, badgeLevel: "bronze" })
    expect(only(sessions.rows)).toMatchObject({ status: "completed", scorePercent: 66, completedAt: NOW })
  })

  test("une réponse rédigée et un cahier ne changent pas la note : 8 points sur 11 donnent 72 %", async () => {
    const questions = [auto(0, 3), auto(1, 5), auto(2, 3), auto(3, 4, "written"), auto(4, 2, "notebook")]
    const written = (correct: boolean) => attempt(3, correct, { selectedAnswerIds: [], responseText: "Non, car…" })
    const scored = [attempt(0, true), attempt(1, true), attempt(2, false)]
    for (const attempts of [[...scored, written(false), attempt(4, false)], scored, [...scored, written(true), attempt(4, false)]])
      expect((await closed({ total: 5, questions, attempts })).scorePercent).toBe(72)
  })

  test("une question sans tentative est fausse, une tentative d'une question étrangère est ignorée", async () => {
    expect((await closed({ total: 2, attempts: [attempt(0, true), attempt(99, true)] })).scorePercent).toBe(50)
  })

  test("un exercice sans question corrigée automatiquement donne 0, jamais une division par zéro", async () => {
    expect((await closed({ total: 1, questions: [auto(0, 1, "written")], attempts: [] })).scorePercent).toBe(0)
  })

  test.each([
    [47, "bronze"],
    [48, "bronze"],
    [67, "bronze"],
    [68, "silver"],
    [77, "silver"],
    [78, "gold"],
    [99, "gold"],
    [100, "diamond"],
  ])("borne du barème : %i %% donne %s", async (score, level) => {
    const { sessions, close } = setup({ correct: score })
    expect(okValue(await close())).toMatchObject({ scorePercent: score, badgeLevel: level })
    expect(only(sessions.rows).scorePercent).toBe(score)
  })

  test("il vient des tentatives de la session, en division entière : 9 sur 10 donne 90 et Or, jamais Diamant", async () => {
    const { transaction, close } = setup({ correct: 9, total: 10 })
    expect(okValue(await close())).toEqual({ scorePercent: 90, badgeLevel: "gold", earnedNow: true })
    expect(transaction.calls).toBe(1)
  })
})

describe("la médaille", () => {
  test("premier badge : créé, avec la session qui l'obtient", async () => {
    const { badges, close } = setup({ correct: 80 })
    expect(okValue(await close()).earnedNow).toBe(true)
    expect(badges.upserts).toEqual([{ studentId: 7, exerciseId: 40, sessionId: 5, level: "gold", awardedAt: NOW }])
  })

  // ADR-0147, amendement du 2026-11-27 (II) : la médaille part tout de suite, sans délai de 2 h.
  test.each<[string, Options, number]>([
    ["une médaille qui monte demande un passage de notifications", { correct: 80 }, 1],
    ["un palier égal, aucun", { correct: 85, current: "gold" }, 0],
    ["un refus, aucun", { correct: 100, someone: actor("student", { userId: 99 }) }, 0],
  ])("%s", async (_, options, requests) => {
    const { pushPass, close } = setup(options)
    await close()
    expect(pushPass.requests).toBe(requests)
  })

  test.each<[string, Options, BadgeLevel, BadgeLevel[]]>([
    ["un palier strictement supérieur remplace le badge", { correct: 100, current: "gold" }, "diamond", ["diamond"]],
    ["un palier égal ne le remplace pas", { correct: 85, current: "gold" }, "gold", []],
    ["un palier inférieur ne le remplace pas", { correct: 70, current: "gold" }, "silver", []],
    ["Bronze sous 48 % ne remplace pas l'Argent", { correct: 20, current: "silver" }, "bronze", []],
    ["sous le seuil avec réponses, Bronze est écrit", { correct: 40 }, "bronze", ["bronze"]],
    ["20 % avec des réponses données : Bronze est écrit", { correct: 20 }, "bronze", ["bronze"]],
    ["0 % avec des réponses fausses : Bronze", { correct: 0, total: 3 }, "bronze", ["bronze"]],
  ])("%s", async (_, options, level, upserts) => {
    const { badges, close } = setup(options)
    expect(okValue(await close())).toMatchObject({ badgeLevel: level, earnedNow: upserts.length > 0 })
    expect(badges.upserts.map((row) => row.level)).toEqual(upserts)
  })

  test.each<[string, QuestionAttempt[]]>([
    ["copie sans aucune réponse", list(3, blank)],
    ["session sans aucune tentative", []],
  ])("%s : aucune médaille", async (_, attempts) => {
    const { badges, close } = setup({ total: 3, attempts })
    expect(okValue(await close())).toEqual({ scorePercent: 0, badgeLevel: null, earnedNow: false })
    expect(badges.upserts).toEqual([])
  })

  // UDR-0205 : la copie presque vide reste faite (la lacune s'ouvre), sans médaille.
  test("moins de la moitié répondue : aucune médaille, mais la lacune s'ouvre", async () => {
    const { badges, gaps, close } = setup({ total: 3, attempts: [attempt(0, false), blank(1), blank(2)] })
    expect(okValue(await close())).toEqual({ scorePercent: 0, badgeLevel: null, earnedNow: false })
    expect(badges.upserts).toEqual([])
    expect(gaps.calls.map(([method]) => method)).toEqual(["open"])
  })

  test("la moitié des questions répondues, même faux : Bronze", async () => {
    const { badges, close } = setup({ total: 4, attempts: [attempt(0, false), attempt(1, false), blank(2), blank(3)] })
    expect(okValue(await close())).toEqual({ scorePercent: 0, badgeLevel: "bronze", earnedNow: true })
    expect(badges.upserts.map((row) => row.level)).toEqual(["bronze"])
  })

  test("exercice du cahier seul : la copie compte comme traitée, Bronze", async () => {
    const options = { total: 1, questions: [auto(0, 1, "notebook")], attempts: [blank(0)] }
    expect(await closed(options)).toMatchObject({ scorePercent: 0, badgeLevel: "bronze" })
  })
})

describe("la lacune", () => {
  const opened = ["open", { studentId: 7, essentialId: 9, sourceSessionId: 5, at: NOW }]
  const counted = ["increment", { id: 70 }]
  const resolved = (status: string) => ["resolve", { id: 70, status, sessionId: 5, at: NOW }]
  const remediation = { kind: "remediation", knowledgeGapId: 70 } as const

  // Décision du porteur (2026-11-09) : Bronze et Argent sont en remédiation ; la note affichée sur 20 décide.
  test.each<[string, Options, unknown[]]>([
    ["échec sans lacune en attente : ouverte sur la fiche", { correct: 40 }, [opened]],
    ["échec avec une lacune en attente : un échec de plus", { correct: 47, pending: gap() }, [counted]],
    ["49 % s'affiche 10/20 (Bronze) : ouverte", { correct: 49 }, [opened]],
    ["49 % avec une lacune en attente : un échec de plus", { correct: 49, pending: gap() }, [counted]],
    ["74 % s'affiche 15/20 (Argent) : ouverte", { correct: 74 }, [opened]],
    ["77 % (Argent) en remédiation : un échec de plus, pas levée", { correct: 77, pending: gap(), fields: remediation }, [counted]],
    ["copie sans aucune réponse : rien d'ouvert", { total: 3, attempts: list(3, blank) }, []],
    ["copie sans aucune réponse : rien de compté", { total: 3, attempts: list(3, blank), pending: gap() }, []],
    ["remédiation réussie à l'Or (78 %) : remédiée", { correct: 78, pending: gap(), fields: remediation }, [resolved("remediated")]],
    ["session standard à l'Or (78 %) : auto-corrigée", { correct: 78, pending: gap() }, [resolved("self_corrected")]],
    ["réussite sans lacune : rien", { correct: 100 }, []],
    ["CA-22, toute la leçon réussie : rien de levé", { correct: 100, essentialId: null, pending: gap() }, []],
    ["CA-22, toute la leçon ratée : rien de compté", { correct: 40, essentialId: null, pending: gap() }, []],
  ])("%s", async (_, options, calls) => {
    const { gaps, close } = setup(options)
    await close()
    expect(gaps.calls).toEqual(calls)
  })

  test("CA-22 : un exercice de toute la leçon raté n'ouvre aucune lacune, mais note et badge restent", async () => {
    const { sessions, gaps, close } = setup({ correct: 40, essentialId: null })
    expect(okValue(await close())).toMatchObject({ scorePercent: 40, badgeLevel: "bronze" })
    expect(gaps.calls).toEqual([])
    expect(only(sessions.rows)).toMatchObject({ status: "completed", scorePercent: 40, completedAt: NOW })
  })
})

test.each<[string, Options]>([
  ["un autre élève", { correct: 100, someone: actor("student", { userId: 8 }) }],
  ["une session déjà close", { correct: 100, fields: { status: "completed" } }],
])("refus, %s : rien n'est terminé", async (_, options) => {
  const { sessions, transaction, close } = setup(options)
  expect(codeOf(await close())).toBe("forbidden")
  expect(only(sessions.rows).completedAt).toBeNull()
  expect(transaction.calls).toBe(0)
})

// Chantier dashboard-aarrr, Lot A : la clôture journalise exercise_completed et active_day, une fois par séance.
describe("les événements", () => {
  const pupil = actor("student", { schoolId: 3 })
  const classrooms = memberships(membership("active", 11))
  /** 7 bonnes réponses sur 10 : Argent. */
  async function logged(options: Options = {}, log = new FakeEventLog(), times = 1) {
    const base = { correct: 7, total: 10, someone: pupil, essentialId: null, classrooms, fields: { classroomAssignmentId: 4 } }
    for (let turn = 0; turn < times; turn += 1) expect((await setup({ ...base, log, ...options }).close()).ok).toBe(true)
    return log
  }

  test("un seul exercise_completed : rôle, établissement, classe, médaille, score, durée", async () => {
    const completed = only((await logged()).named("exercise_completed"))
    expect(completed).toMatchObject({
      userId: 7,
      role: "student",
      schoolId: 3,
      classroomId: 11,
      dedupKey: "done:SeSsIoN0000005",
      occurredAt: NOW,
    })
    expect(completed.properties).toEqual({ exercise_id: 40, medal: "silver", score: 70, duration_s: 360, assigned: true })
  })

  test("la même séance clôturée deux fois ne laisse qu'un exercise_completed et un active_day", async () => {
    const log = await logged({}, new FakeEventLog(), 2)
    expect([log.named("exercise_completed").length, log.named("active_day").length]).toEqual([1, 1])
  })

  test("l'active_day de l'élève est au jour d'Abidjan", async () => {
    expect(only((await logged()).named("active_day"))).toMatchObject({ userId: 7, role: "student", dedupKey: "active:7:2026-12-02" })
  })

  test("un exercice libre est marqué assigned false", async () => {
    expect(only((await logged({ fields: {} })).named("exercise_completed")).properties.assigned).toBe(false)
  })

  test("une panne du journal ne casse pas la clôture ; sans journal, elle réussit comme avant", async () => {
    const log = new FakeEventLog()
    log.failNext = true
    expect((await closed({ correct: 7, total: 10, someone: pupil, log })).scorePercent).toBe(70)
    expect((await closed({ correct: 7, total: 10, someone: pupil, log: null })).scorePercent).toBe(70)
  })

  test("sans classe connue de l'élève, ou sans annuaire des classes, l'événement n'a pas de classe", async () => {
    for (const unknown of [memberships(null), null])
      expect(only((await logged({ classrooms: unknown })).named("exercise_completed")).classroomId).toBeNull()
  })

  test("une copie vide n'a pas de médaille : medal null, score 0", async () => {
    const { properties } = only((await logged({ attempts: list(10, blank) })).named("exercise_completed"))
    expect([properties.medal, properties.score]).toEqual([null, 0])
  })

  test("aucune propriété n'est une donnée personnelle", async () => {
    const keys = (await logged()).events.flatMap(({ properties }) => Object.keys(properties))
    expect(keys.filter((key) => Event.FORBIDDEN_PROPERTIES.includes(key))).toEqual([])
  })
})
