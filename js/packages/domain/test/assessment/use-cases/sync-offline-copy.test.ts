import { describe, expect, test } from "vitest"
import { AnswerShuffle } from "../../../src/assessment/entities/answer-shuffle.ts"
import type { Exercise } from "../../../src/assessment/entities/exercise.ts"
import type { ExerciseSession } from "../../../src/assessment/entities/exercise-session.ts"
import type { Question } from "../../../src/assessment/entities/question.ts"
import {
  actor,
  assignment,
  codeOf,
  EXERCISE_ID,
  exercise,
  FakeEventLog,
  FakeSessions,
  gap,
  membership,
  okValue,
  only,
  question,
  refusal,
  secondsAfter,
  session,
  student,
} from "../fakes.ts"
import { ISSUED, NOW, offline, UUID } from "./offline-copy.ts"

// hors-connexion, Lot C (CA-8 à CA-14, menace P4, R1 à R6) : une copie rendue hors ligne est vérifiée, recorrigée par le serveur
// (aucune note envoyée n'est lue), bornée en heure, rejouée sans effet, et rien n'est écrit quand elle est refusée.
const OTHER_UUID = UUID.replace("3f", "4f")
const DAYS = 86_400
const at = (seconds: number) => secondsAfter(NOW, seconds)

/** Quatre propositions, la première juste. */
const choice = (id: number): Question =>
  question(
    id,
    "single_choice",
    [0, 1, 2, 3].map((rank) => [id * 10 + rank, `P${rank}`, rank === 0] as const),
  )
const [first, second] = [choice(1), choice(2)] as const
const base = exercise([first, second])

/** L'appareil poste des indices d'affichage du mélange dont la graine est l'identifiant de l'exercice (paquet du Lot B). */
const shown = ({ id: questionId, answerIds: ids }: Question, wanted: readonly number[], avoid?: readonly number[]) => {
  const order = AnswerShuffle.for({ sessionId: EXERCISE_ID, questionId, ids, ...(avoid ? { avoid } : {}) })
  return { display_order: wanted.map((id) => String(order.indexOf(id))) }
}
const right = (of: Question) => shown(of, [of.id * 10])
const wrong = (of: Question) => shown(of, [of.id * 10 + 1])
const half = { "1": right(first), "2": wrong(second) }
const full = { "1": right(first), "2": right(second) }

const row = ({ rows }: FakeSessions): ExerciseSession => only(rows)
const attemptOf = ({ given }: FakeSessions, questionId: number) => only(given.filter((attempt) => attempt.questionId === questionId))

type Setup = ReturnType<typeof offline>
/** Refus attendu : le code, la raison, et rien d'écrit. */
async function expectRefused(
  { sessions, badges, pushPass }: Setup,
  result: Awaited<ReturnType<Setup["sync"]>>,
  code: string,
  reason?: string,
) {
  expect(codeOf(result)).toBe(code)
  if (reason && !result.ok) expect(result.errors.base).toEqual([reason])
  expect([sessions.given, badges.upserts, pushPass.requests, sessions.received.size]).toEqual([[], [], 0, 0])
}

describe("la copie rangée", () => {
  test("CA-8 : corrigée par le serveur, terminée, avec l'heure d'origine et l'heure de réception", async () => {
    const { sessions, sync } = offline(base)
    const synced = okValue(await sync({ answers: half }))
    expect(synced).toEqual({ session: row(sessions), alreadySynced: false })
    expect(row(sessions)).toMatchObject({
      studentId: 7,
      exerciseId: 40,
      status: "completed",
      kind: "standard",
      scorePercent: 50,
      correctCount: 1,
      answeredCount: 2,
      questionCount: 2,
      progressPercent: 100,
      startedAt: at(-1800),
      completedAt: at(-600),
    })
    expect(only([...sessions.received])).toEqual([`7|${UUID}`, { session: synced.session, receivedAt: NOW }])
    expect(sessions.given.map(({ questionId, correct }) => [questionId, correct])).toEqual([
      [1, true],
      [2, false],
    ])
  })

  test("la médaille est décernée comme à la clôture en ligne", async () => {
    const { sessions, badges, sync } = offline(base)
    await sync({ answers: full })
    expect(row(sessions).scorePercent).toBe(100)
    expect(only(badges.upserts)).toMatchObject({ studentId: 7, exerciseId: 40, level: "diamond", awardedAt: NOW })
  })

  // UDR-0205 : une réponse sur trois : faite (la lacune s'ouvre), sans médaille ; deux sur trois : Bronze.
  test("presque vide, pas de médaille ; à la moitié répondue, Bronze", async () => {
    const { badges, gaps, sync } = offline(exercise([first, second, choice(3)]))
    const one = { "1": wrong(first) }
    expect((await sync({ answers: one })).ok).toBe(true)
    expect(badges.upserts).toEqual([])
    expect(gaps.calls.map(([method]) => method)).toEqual(["open"])

    expect((await sync({ answers: { ...one, "2": wrong(second) }, clientCopyId: OTHER_UUID })).ok).toBe(true)
    expect(badges.upserts.map(({ level }) => level)).toEqual(["bronze"])
  })

  // ADR-0147, amendement du 2026-11-27 (II) : la copie corrigée part tout de suite.
  test("elle demande un passage de notifications ; un rejeu ou un refus, aucun", async () => {
    const { pushPass, token, sync } = offline(base)
    await sync({ answers: half })
    expect(pushPass.requests).toBe(1)
    await sync({ answers: half })
    await sync({ answers: half, packToken: await token({ studentId: 8 }) })
    expect(pushPass.requests).toBe(1)
  })

  test("CA-10 : une note envoyée (score, provisional_percent) n'est jamais lue", async () => {
    const { sessions, sync } = offline(base)
    await sync({ answers: half, score: 100, provisional_percent: 100, status: "synced" })
    expect(row(sessions).scorePercent).toBe(50)
  })

  test("une lacune en attente est levée par une copie à l'Or, comme à la clôture en ligne", async () => {
    const { sessions, gaps, sync } = offline(base, { pending: gap() })
    await sync({ answers: full })
    expect(row(sessions)).toMatchObject({ kind: "remediation", knowledgeGapId: 70 })
    expect(gaps.calls).toEqual([["resolve", { id: 70, status: "remediated", sessionId: row(sessions).id, at: NOW }]])
  })

  test("un exercice de toute la leçon, sans notion : rangée sans toucher aux lacunes", async () => {
    const { gaps, sync } = offline(exercise([first, second], { essentialId: null }))
    expect((await sync({ answers: half })).ok).toBe(true)
    expect(gaps.calls).toEqual([])
  })

  test("S2 : la pause est relue sous le verrou de l'élève et de l'exercice, avant l'écriture", async () => {
    const { sessions, sync } = offline(base)
    await sync({ answers: half })
    const key = { studentId: 7, exerciseId: 40 }
    expect(sessions.calls).toEqual([
      ["lockRestartWindow", key],
      ["recentCompletions", key],
    ])
  })
})

describe("le devoir", () => {
  const assigned = [assignment()]
  const rendered = session({ id: 1, status: "completed", scorePercent: 50, classroomAssignmentId: 55, completedAt: at(-3 * 3600) })

  test.each<[string, Parameters<typeof offline>[1], number | null]>([
    ["classe principale archivée : rangée sans rattachement", { member: membership("archived"), assigned }, null],
    ["déjà rendu en ligne : rattachée", { member: membership(), assigned, sessions: new FakeSessions(rendered) }, 55],
    ["à rendre, assigné depuis l'émission du jeton : rattachée (la marque se lit côté enseignant)", { member: membership(), assigned }, 55],
  ])("%s", async (_, options, id) => {
    const { token, sync } = offline(base, options)
    const synced = okValue(await sync({ answers: half, packToken: await token({ issuedAt: at(-2 * DAYS) }) }))
    expect(synced).toMatchObject({ alreadySynced: false, session: { classroomAssignmentId: id } })
  })
})

describe("CA-9 : le rejeu", () => {
  /** Le premier findByClientCopyId ne voit rien : l'autre requête n'a pas encore écrit. */
  class RacingSessions extends FakeSessions {
    raced = false
    override async findByClientCopyId(input: { studentId: number; clientCopyId: string }) {
      if (this.raced) return super.findByClientCopyId(input)
      this.raced = true
      return null
    }
  }
  class VanishingSessions extends FakeSessions {
    override async recordOfflineCopy() {
      return "duplicate" as const
    }
  }

  test("le même envoi deux fois rend alreadySynced avec la copie existante, sans rien écrire", async () => {
    const { sessions, badges, sync } = offline(base)
    const { session: stored } = okValue(await sync({ answers: half }))
    expect(okValue(await sync({ answers: half }))).toEqual({ session: stored, alreadySynced: true })
    expect([sessions.rows.length, sessions.given.length, badges.upserts.length]).toEqual([1, 2, 1])
  })

  test("deux envois en même temps n'écrivent qu'une copie", async () => {
    const sessions = new RacingSessions()
    const { badges, pushPass, sync } = offline(base, { sessions })
    await sync({ answers: half })
    sessions.raced = false
    expect(okValue(await sync({ answers: half }))).toEqual({ session: row(sessions), alreadySynced: true })
    expect([sessions.given.length, badges.upserts.length, pushPass.requests]).toEqual([2, 1, 1])
  })

  test("un rejeu reste alreadySynced même si l'exercice a changé depuis", async () => {
    const { exercises, sync } = offline(base)
    await sync({ answers: half })
    exercises.stored = [exercise([first.with({ content: "Autre énoncé" }), second])]
    expect(okValue(await sync({ answers: half })).alreadySynced).toBe(true)
  })

  test("une copie annoncée en double mais introuvable ensuite est refusée conflict", async () => {
    const setup = offline(base, { sessions: new VanishingSessions() })
    await expectRefused(setup, await setup.sync({ answers: half }), "conflict")
  })
})

describe("les refus n'écrivent rien", () => {
  type Case = {
    options?: Parameters<typeof offline>[1]
    signing?: Parameters<Setup["token"]>[0]
    fields?: Record<string, unknown>
    someone?: typeof student | null
    /** L'exercice tel qu'il est à la réception. */
    now?: Exercise
  }
  const finished = [20, 15, 10].map((minutes, id) => session({ id, status: "completed", scorePercent: 50, completedAt: at(-minutes * 60) }))
  const edited = exercise([first.with({ content: "Énoncé modifié" }), second])

  test.each<[string, Case, string, string?]>([
    ["CA-11 : le jeton d'un autre élève", { signing: { studentId: 8 } }, "forbidden", "wrong_owner"],
    ["F4 : un jeton de plus de 30 jours", { signing: { issuedAt: at(-31 * DAYS), signedAt: at(-31 * DAYS) } }, "forbidden", "expired"],
    ["CA-11 : un jeton altéré", { fields: { packToken: "jeton-1x" } }, "forbidden", "wrong_owner"],
    ["le jeton d'un autre exercice", { signing: { exerciseId: 41 } }, "forbidden", "wrong_owner"],
    ["un compte qui n'est pas élève", { someone: actor("teacher") }, "forbidden"],
    ["sans compte", { someone: null }, "forbidden"],
    ["un exercice qui n'existe plus", { fields: { exercisePublicId: "absent0000000x" } }, "not_found"],
    ["CA-13 : l'accès bloqué à la réception", { options: { blocked: true } }, "locked", "subscription_required"],
    ["CA-13 : un exercice dépublié", { now: exercise([first, second], { status: "draft" }) }, "forbidden", "not_published"],
    ["CA-13 : un exercice modifié depuis l'émission du paquet", { now: edited }, "conflict", "stale"],
    ["l'empreinte courante injectée décide", { options: { currentDigest: () => "ailleurs" } }, "conflict", "stale"],
    ["CA-14 : la 4e copie d'affilée", { options: { sessions: new FakeSessions(...finished) } }, "conflict", "paused"],
    ["R5 : une question d'un autre exercice", { fields: { answers: { "99": { display_order: ["0"] } } } }, "invalid", "invalid_copy"],
    ["R5 : un identifiant illisible", { fields: { clientCopyId: "pas-un-uuid" } }, "invalid"],
    ["R5 : une heure illisible", { fields: { submittedAt: "hier" } }, "invalid"],
  ])("%s", async (_, { options, signing, fields, someone = student, now }, code, reason) => {
    const setup = offline(base, options)
    if (now) setup.exercises.stored = [now]
    const packToken = await setup.token(signing)
    await expectRefused(setup, await setup.sync({ packToken, answers: half, ...fields }, someone), code, reason)
  })

  test("CA-14 : la pause dit l'heure de reprise", async () => {
    const { sync } = offline(base, { sessions: new FakeSessions(...finished) })
    expect(refusal(await sync({ answers: half }))).toEqual(["conflict", { base: ["paused"], resume_at: [at(20 * 60).toISOString()] }])
  })
})

describe("CA-12 : les heures bornées", () => {
  test.each([
    ["dans le futur : la réception", ISSUED, [3600, 7200], NOW],
    ["de plus de 30 jours : la borne", at(-40 * DAYS), [-45 * DAYS, -31 * DAYS], at(-30 * DAYS)],
    ["avant le paquet : l'émission", ISSUED, [-7200, -7000], ISSUED],
  ])("%s", async (_, issuedAt, [started = 0, submitted = 0], bound) => {
    const { sessions, token, sync } = offline(base)
    const packToken = await token({ issuedAt })
    await sync({ packToken, answers: half, startedAt: at(started).toISOString(), submittedAt: at(submitted).toISOString() })
    expect(row(sessions)).toMatchObject({ startedAt: bound, completedAt: bound })
  })
})

describe("une réponse que l'appareil n'aurait pas rangée compte fausse et sans réponse", () => {
  test.each<[string, unknown]>([
    ["un texte mal encodé", { response_text: "\uD800" }],
    ["une sélection mal formée", { display_order: ["0", "1", "2", "3"] }],
    ["une question absente", undefined],
  ])("%s", async (_, given) => {
    const { sessions, sync } = offline(base)
    expect((await sync({ answers: { "2": right(second), ...(given ? { "1": given } : {}) } })).ok).toBe(true)
    expect(attemptOf(sessions, 1)).toMatchObject({ correct: false, unanswered: true })
    expect(row(sessions).scorePercent).toBe(50)
  })
})

// Les autres types : numérique, ordre, réponse rédigée, cahier, trous, listes à plusieurs cases (même correction qu'en ligne).
describe("les autres types", () => {
  /** La copie juste aux deux premières questions, plus une réponse à la troisième. */
  async function graded(added: Question, answer: unknown) {
    const { sessions, sync } = offline(exercise([first, second, added]))
    okValue(await sync({ answers: { ...full, [added.id]: answer } }))
    return { attempt: attemptOf(sessions, added.id), score: row(sessions).scorePercent }
  }

  test("un nombre juste est corrigé, un texte trop long compte non répondu", async () => {
    const numeric = question(3, "numeric", [[31, "42", true]])
    expect((await graded(numeric, { response_text: "42" })).attempt).toMatchObject({ correct: true, responseText: "42" })
    expect((await graded(numeric, { response_text: "9".repeat(201) })).attempt.unanswered).toBe(true)
  })

  test("un ordre est corrigé sur les identifiants dans l'ordre de l'élève", async () => {
    const ordering = question(3, "ordering", [
      [31, "a", true],
      [32, "b", true],
      [33, "c", true],
    ])
    const { attempt } = await graded(ordering, shown(ordering, [33, 32, 31], [31, 32, 33]))
    expect(attempt).toMatchObject({ correct: false, unanswered: false, selectedAnswerIds: [33, 32, 31] })
  })

  test("une réponse rédigée est gardée sans note ; le cahier n'a aucun champ", async () => {
    const written = await graded(question(3, "written"), { response_text: "Ma réponse" })
    expect([written.attempt.responseText, written.score]).toEqual(["Ma réponse", 100])
    const notebook = await graded(question(3, "notebook"), { response_text: "ignoré" })
    expect(notebook.attempt).toMatchObject({ unanswered: true, responseText: null })
    expect(notebook.score).toBe(100)
  })

  test("des trous à plusieurs cases : un verdict par case", async () => {
    const fill = question(3, "fill_blank", [
      [31, "un", true, 0],
      [32, "deux", true, 1],
    ])
    const { attempt, score } = await graded(fill, { blanks: { "0": "un", "1": "faux" } })
    expect(attempt).toMatchObject({ blankResults: [true, false], responseText: "un ; faux" })
    expect(score).toBe(83)
  })

  test("des listes à plusieurs cases : une case sautée reste vide, un indice hors bornes n'est pas rangé", async () => {
    const select = question(3, "select", [
      [31, "a", true, 0],
      [32, "b", false, 0],
      [33, "c", true, 1],
      [34, "d", false, 1],
    ])
    const [index] = shown(select, [31]).display_order
    expect((await graded(select, { blanks: { "0": index, "1": "" } })).attempt).toMatchObject({
      blankResults: [true, false],
      selectedAnswerIds: [31],
    })
    expect((await graded(select, { blanks: { "0": "9", "1": "abc" } })).attempt).toMatchObject({ correct: false, unanswered: true })
  })
})

// Chantier dashboard-aarrr, Lot A : une copie rangée écrit exercise_completed et active_day ; la rejouer ne double rien.
describe("les événements", () => {
  const pupil = actor("student", { schoolId: 3 })
  const classed = { member: membership() }

  test("un exercise_completed : médaille, score, durée du travail, à l'heure du rendu", async () => {
    const log = new FakeEventLog()
    await offline(base, { ...classed, log }).sync({ answers: full }, pupil)
    const completed = only(log.named("exercise_completed"))
    expect(completed).toMatchObject({ userId: 7, role: "student", classroomId: 3, dedupKey: "done:new0", occurredAt: at(-600) })
    expect(completed.properties).toMatchObject({ medal: "diamond", score: 100, duration_s: 1200, exercise_id: 40 })
    expect(log.named("active_day")).toHaveLength(1)
  })

  // Lot E5 (pilotage-produit) : offline_copy_synced, une fois par copie rangée, à l'heure de réception.
  test("offline_copy_synced à l'heure de réception ; la même copie deux fois ne double aucun événement", async () => {
    const log = new FakeEventLog()
    const { sync } = offline(base, { ...classed, log })
    for (let turn = 0; turn < 2; turn += 1) expect((await sync({ answers: full }, pupil)).ok).toBe(true)
    const synced = only(log.named("offline_copy_synced"))
    expect(synced).toMatchObject({ userId: 7, role: "student", schoolId: 3, dedupKey: "offsync:new0", occurredAt: NOW })
    expect(synced.properties).toEqual({ exercise_id: 40 })
    expect([log.named("exercise_completed").length, log.named("active_day").length]).toEqual([1, 1])
  })

  test("une copie vide n'a pas de médaille ; sans classe principale, l'événement n'a pas de classe", async () => {
    const log = new FakeEventLog()
    await offline(base, { log }).sync({}, pupil)
    const completed = only(log.named("exercise_completed"))
    expect([completed.properties.medal, completed.properties.score, completed.classroomId]).toEqual([null, 0, null])
  })

  test("une copie refusée n'écrit rien", async () => {
    const log = new FakeEventLog()
    const { sync } = offline(base, { ...classed, log })
    expect((await sync({ answers: full }, actor("student", { userId: 8 }))).ok).toBe(false)
    expect(log.events).toEqual([])
  })

  test("une panne du journal ne casse pas la synchronisation ; sans journal elle réussit comme avant", async () => {
    const log = new FakeEventLog()
    log.failNext = true
    expect((await offline(base, { log }).sync({ answers: full }, pupil)).ok).toBe(true)
    expect((await offline(base, { log: null }).sync({ answers: full }, pupil)).ok).toBe(true)
  })
})
