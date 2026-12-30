import { expect, test } from "vitest"
import { PushCandidate } from "../../../src/communication/entities/push-candidate.ts"
import { PushMessage } from "../../../src/communication/entities/push-message.ts"
import { PushMotive } from "../../../src/communication/entities/push-motive.ts"
import { PushSubscription } from "../../../src/communication/entities/push-subscription.ts"
import type { PushCandidatesPort } from "../../../src/communication/ports/push-candidates-port.ts"
import type { PushDeliveryRepositoryPort } from "../../../src/communication/ports/push-delivery-repository-port.ts"
import type { PushAnswer, PushGatewayPort } from "../../../src/communication/ports/push-gateway-port.ts"
import type { PushMotiveSettingRepositoryPort } from "../../../src/communication/ports/push-motive-setting-repository-port.ts"
import type { PushPreferenceRepositoryPort } from "../../../src/communication/ports/push-preference-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../../../src/communication/ports/push-subscription-repository-port.ts"
import { DeliverPushNotifications } from "../../../src/communication/use-cases/deliver-push-notifications.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { DAY, FakeEventLog, FakeLogger, FakeReporter, MINUTE, partial, unwrap, utc } from "../fakes.ts"

const NOON = utc(2026, 11, 18, 12, 30)
const NIGHT = utc(2026, 11, 18, 2)
const after = (minutes: number) => new Date(NOON.getTime() + minutes * MINUTE)
const translate = (key: string) => key

const candidate = ({ userId = 1, motive = "quiz_prep", key = "k", validUntil = null as Date | null } = {}) =>
  // « résultat » a deux textes : sans sa nature, son gabarit n'existe pas.
  new PushCandidate({ userId, motive, objectKey: key, url: "/", variables: motive === "result" ? { kind: "copy" } : {}, validUntil })
const sub = (id: number, userId = 1) => new PushSubscription({ id, userId, endpoint: `https://push.test/${id}`, p256dh: "p", auth: "a" })

type Options = {
  candidates?: PushCandidate[]
  /** Ce que rend la relecture d'un seul élève ; par défaut, la même liste. */
  reread?: PushCandidate[]
  subs?: PushSubscription[]
  off?: number[]
  /** Les réponses de la passerelle, la dernière répétée. */
  answers?: string[]
  now?: Date
  enabled?: boolean
  automatic?: readonly string[]
  /** Le nombre d'échecs rendu pour chaque abonnement. */
  failureCounts?: Record<number, number>
  isRecordSuccessBroken?: boolean
  /** [élève, motif, clé] déjà partis ; count : envois du jour, par date ou pour toutes. */
  sent?: [number, string, string][]
  count?: number | Record<string, number>
  /** Les notifications d'exercices déjà reçues, par date, et la dernière. */
  exerciseCount?: Record<string, number>
  lastExerciseAt?: Date | null
  isRecorded?: boolean
  brokenFor?: number[]
  /** Les clés dont l'écriture échoue. */
  unwritable?: string[]
}

async function pass(options: Options = {}) {
  const { candidates = [candidate()], reread = candidates, subs = [sub(10)], off = [], now = NOON, enabled = true } = options
  const { automatic = PushMotive.ALL, failureCounts = {}, isRecordSuccessBroken = false } = options
  const { sent = [], count = 0, isRecorded = true, brokenFor = [], unwritable = [] } = options
  const { exerciseCount = {}, lastExerciseAt = null } = options
  const answers = [...(options.answers ?? ["delivered"])]
  const out = {
    reads: [] as unknown[],
    calls: [] as [number | null, PushMessage][],
    rows: [] as unknown[][],
    counted: [] as unknown[],
    deleted: [] as number[],
    successes: [] as number[],
    failures: [] as number[],
    resets: [] as number[],
  }
  const reporter = new FakeReporter()
  const logger = new FakeLogger()
  const useCase = new DeliverPushNotifications({
    candidates: partial<PushCandidatesPort>({
      for: async ({ userIds = null }) => {
        out.reads.push(userIds)
        return userIds === null ? candidates : reread.filter(({ userId }) => userIds.includes(userId))
      },
    }),
    subscriptions: partial<PushSubscriptionRepositoryPort>({
      forUser: async ({ userId }) => subs.filter((it) => it.userId === userId),
      delete: async ({ id }) => out.deleted.push(id),
      recordSuccess: async ({ id }) => {
        if (isRecordSuccessBroken) throw new Error("base indisponible")
        out.successes.push(id)
      },
      recordFailure: async ({ id }) => {
        out.failures.push(id)
        return failureCounts[id] ?? 1
      },
      resetFailures: async ({ id }) => void out.resets.push(id),
    }),
    preferences: partial<PushPreferenceRepositoryPort>({ isTurnedOff: async ({ userId }) => off.includes(userId) }),
    settings: partial<PushMotiveSettingRepositoryPort>({ automaticMotives: async () => new Set(automatic) }),
    deliveries: partial<PushDeliveryRepositoryPort>({
      isSent: async ({ userId, motive, objectKey }) => {
        if (brokenFor.includes(userId)) throw new Error("base indisponible")
        return sent.some((it) => it[0] === userId && it[1] === motive && it[2] === objectKey)
      },
      lastSentAt: async ({ motive }) => (motive === "assignment_new" ? lastExerciseAt : null),
      sentCount: async ({ userId, onDate, motive }) => {
        if (motive === "assignment_new") return exerciseCount[onDate] ?? 0
        out.counted.push([userId, onDate])
        return typeof count === "number" ? count : (count[onDate] ?? 0)
      },
      record: async ({ userId, motive, objectKey, status }) => {
        if (unwritable.includes(objectKey)) throw new Error(`écriture refusée : ${objectKey}`)
        out.rows.push([userId, motive, objectKey, status])
        return isRecorded
      },
      findDelivered: async () => null,
    }),
    gateway: {
      deliver: async ({ subscription, message }: Parameters<PushGatewayPort["deliver"]>[0]) => {
        out.calls.push([subscription.id, message])
        return (answers.length > 1 ? answers.shift() : answers[0]) as PushAnswer
      },
    },
    clock: fixedClock(now),
    deliveryEnabled: enabled,
    eventLog: new FakeEventLog(),
    reporter,
    logger,
    translate,
  })
  return { tally: unwrap(await useCase.call()), ...out, reports: reporter.reports, lines: logger.lines }
}
const statuses = ({ rows }: { rows: unknown[][] }) => rows.map((row) => row.at(-1))
const NOTHING = { calls: [], rows: [] }
const SENT = [1, "quiz_prep", "k", "delivered"]

test("un élève abonné reçoit son motif : une ligne envoyée, notée delivered, succès de l'abonnement enregistré", async () => {
  const message = PushMessage.for(candidate(), translate).with({ url: "/?push=k" })

  expect(await pass()).toMatchObject({ tally: { delivered: 1 }, calls: [[10, message]], rows: [SENT], successes: [10] })
})

test("un rappel ne part qu'entre 6 h et 21 h à Abidjan : 5 h 59 et 21 h rien, 6 h oui", async () => {
  for (const now of [utc(2026, 11, 18, 5, 59), utc(2026, 11, 18, 21)]) {
    const { tally, calls, rows } = await pass({ now })
    expect({ tally, calls, rows }).toEqual({ tally: {}, ...NOTHING })
  }
  expect((await pass({ now: utc(2026, 11, 18, 6) })).rows).toEqual([SENT])
})

test("un événement part à toute heure, même à 2 h du matin ; le rappel du même élève attend", async () => {
  const events = ["assignment_new", "announcement", "result"].map((motive) => candidate({ motive, key: motive }))
  const { rows } = await pass({ candidates: [...events, candidate({ key: "q" })], now: NIGHT })

  expect(rows).toEqual([[1, "assignment_new", "assignment_new", "delivered"]])
})

test("la nuit, un événement décoché ne part pas : aucun motif ouvert, les candidats ne sont pas lus", async () => {
  const { tally, rows, reads } = await pass({ candidates: [candidate({ motive: "result" })], now: NIGHT, automatic: ["quiz_prep"] })

  expect({ tally, rows, reads }).toEqual({ tally: {}, rows: [], reads: [] })
})

test.each<[string, Options]>([
  ["le plafond de dix vaut aussi la nuit pour un événement", { candidates: [candidate({ motive: "result" })], now: NIGHT, count: 10 }],
  ["un élève qui a coupé ne reçoit aucun appel", { off: [1] }],
  ["aucun abonnement", { subs: [] }],
])("%s : rien n'est envoyé ni noté", async (_case, options) => {
  const { tally, calls, rows } = await pass(options)

  expect({ tally, calls, rows }).toEqual({ tally: {}, ...NOTHING })
})

test("PUSH_DELIVERY_ENABLED faux : aucun appel au port, l'envoi d'un motif ouvert est noté disabled", async () => {
  const { tally, calls, rows } = await pass({ enabled: false })

  expect({ tally, calls, rows }).toEqual({ tally: { disabled: 1 }, calls: [], rows: [[1, "quiz_prep", "k", "disabled"]] })
})

test("un motif expiré est écarté, un motif encore valide part", async () => {
  const candidates = [candidate({ key: "old", validUntil: after(-1) }), candidate({ key: "ok", validUntil: after(60) })]

  expect((await pass({ candidates })).rows).toEqual([[1, "quiz_prep", "ok", "delivered"]])
})

test("un motif déjà envoyé n'est pas renvoyé, et laisse passer le suivant", async () => {
  const candidates = [candidate({ key: "a" }), candidate({ key: "b" })]

  expect((await pass({ candidates, sent: [[1, "quiz_prep", "a"]] })).rows).toEqual([[1, "quiz_prep", "b", "delivered"]])
})

test.each([
  ["le plus prioritaire de trois", [candidate({ motive: "inactive" }), candidate({ key: "q" }), candidate({ motive: "result" })]],
  ["interro contre devoir à rendre", [candidate({ motive: "assignment_due" }), candidate({ key: "q" })]],
])("un seul motif par élève et par passage : %s", async (_case, candidates) => {
  const { calls, rows } = await pass({ candidates })

  expect(calls).toHaveLength(1)
  expect(rows).toEqual([[1, "quiz_prep", "q", "delivered"]])
})

test("chaque élève reçoit son propre motif", async () => {
  const { tally, rows } = await pass({ candidates: [candidate(), candidate({ userId: 2 })], subs: [sub(10), sub(11, 2)] })

  expect(rows.map(([userId]) => userId)).toEqual([1, 2])
  expect(tally).toEqual({ delivered: 2 })
})

test("dix envois déjà partis ce jour d'Abidjan : plus rien ne part ; neuf : un dixième part", async () => {
  expect(await pass({ count: 10 })).toMatchObject({ ...NOTHING, counted: [[1, "2026-11-18"]] })
  expect((await pass({ count: 9 })).rows).toHaveLength(1)
})

test("le plafond se compte par élève et par jour : le lendemain, le motif repart", async () => {
  const count = { "2026-11-18": 10 }

  expect(await pass({ count })).toMatchObject({ ...NOTHING, counted: [[1, "2026-11-18"]] })
  expect(await pass({ count, now: new Date(NOON.getTime() + DAY) })).toMatchObject({ counted: [[1, "2026-11-19"]], rows: [SENT] })
})

test("10 hier, 0 aujourd'hui : l'envoi part", async () => {
  expect(await pass({ count: { "2026-11-17": 10 } })).toMatchObject({ counted: [[1, "2026-11-18"]], rows: [SENT] })
})

test("abonnement refusé (gone) : supprimé, noté gone", async () => {
  const result = await pass({ answers: ["gone"] })

  expect(result.deleted).toEqual([10])
  expect(statuses(result)).toEqual(["gone"])
})

test.each([
  [undefined, "retry", []],
  [2, "retry", []],
  [3, "failed", [10]],
])("échec passager, %s échecs comptés : noté %s, compteur remis à zéro au troisième seulement", async (failures, status, resets) => {
  const result = await pass({ answers: ["retry"], failureCounts: failures === undefined ? {} : { 10: failures } })

  expect(result).toMatchObject({ tally: { [status]: 1 }, failures: [10], resets })
  expect(statuses(result)).toEqual([status])
})

test("non configuré : noté not_configured, aucun échec compté, aucune erreur", async () => {
  const result = await pass({ answers: ["not_configured"] })

  expect([result.failures, result.reports, statuses(result)]).toEqual([[], [], ["not_configured"]])
})

test("plusieurs navigateurs : un appel chacun, delivered si au moins un a reçu", async () => {
  const result = await pass({ subs: [sub(10), sub(11)], answers: ["gone", "delivered"] })

  expect(result.calls.map(([id]) => id)).toEqual([10, 11])
  expect(result).toMatchObject({ deleted: [10], successes: [11] })
  expect(statuses(result)).toEqual(["delivered"])
})

test.each([
  [["retry", "gone"], 1, "retry"],
  [["not_configured", "gone"], 1, "not_configured"],
  [["gone", "gone"], 1, "gone"],
  [["retry", "gone"], 3, "failed"],
  [["retry", "not_configured"], 3, "failed"],
  [["retry", "delivered"], 1, "delivered"],
])("statut agrégé de deux navigateurs : %j, %i échec(s) → %s", async (answers, failures, status) => {
  expect(statuses(await pass({ subs: [sub(10), sub(11)], answers, failureCounts: { 10: failures } }))).toEqual([status])
})

test("une réponse inconnue de la passerelle est un bogue : le passage signale l'élève et n'écrit rien", async () => {
  const { rows, reports } = await pass({ answers: ["boom"] })

  expect(rows).toEqual([])
  expect(reports).toMatchObject([{ error: expect.any(TypeError), handled: true, context: { user_id: 1 } }])
})

test.each(PushMotive.ALL)("décoché, rien ne part : %s", async (motive) => {
  expect(await pass({ candidates: [candidate({ motive })], automatic: [] })).toMatchObject(NOTHING)
})

test("seuls les motifs cochés partent : un motif coché sert tous les élèves, un décoché aucun", async () => {
  const candidates = [
    candidate({ motive: "unfinished", key: "u1" }),
    candidate({ userId: 2, motive: "unfinished", key: "u2" }),
    candidate({ userId: 3, motive: "inactive", key: "i3" }),
  ]

  expect((await pass({ candidates, subs: [sub(10), sub(11, 2), sub(12, 3)], automatic: ["unfinished"] })).rows).toEqual([
    [1, "unfinished", "u1", "delivered"],
    [2, "unfinished", "u2", "delivered"],
  ])
})

test("l'annonce demande sa case : cochée elle part, décochée non", async () => {
  const candidates = [candidate({ motive: "announcement", key: "a" })]

  expect((await pass({ candidates, automatic: ["announcement"] })).rows).toEqual([[1, "announcement", "a", "delivered"]])
  expect((await pass({ candidates, automatic: ["quiz_prep"] })).rows).toEqual([])
})

test("un motif décoché plus urgent ne bloque pas un motif coché moins urgent", async () => {
  const candidates = [candidate({ motive: "assignment_new", key: "n" }), candidate({ key: "q" })]
  const { calls, rows } = await pass({ candidates, automatic: ["assignment_new"] })

  expect(calls).toHaveLength(1)
  expect(rows).toEqual([[1, "assignment_new", "n", "delivered"]])
})

test("PRD 3.7 : le motif relu pour ce seul élève n'est plus prêt : aucun appel au port, aucune ligne", async () => {
  expect(await pass({ reread: [] })).toMatchObject({ ...NOTHING, reads: [null, [1]] })
})

test("PRD 3.7 : le motif relu et encore prêt part ; un motif relu expiré ne part pas", async () => {
  expect((await pass({ reread: [candidate()] })).rows).toEqual([SENT])
  expect(await pass({ reread: [candidate({ validUntil: after(-1) })] })).toMatchObject(NOTHING)
})

test("le dépôt échoue pour un élève : l'erreur est signalée et les élèves suivants sont servis", async () => {
  const candidates = [candidate(), candidate({ userId: 2 })]
  const { rows, reports } = await pass({ candidates, subs: [sub(10), sub(11, 2)], brokenFor: [1] })

  expect(rows.map(([userId]) => userId)).toEqual([2])
  expect(reports.map(({ context }) => context)).toEqual([{ user_id: 1, motive: "quiz_prep" }])
})

test("l'écriture après le départ échoue : l'envoi est quand même noté, l'erreur est signalée", async () => {
  const { rows, reports } = await pass({ isRecordSuccessBroken: true })

  expect(rows).toEqual([SENT])
  expect(reports).toHaveLength(1)
})

test("un envoi parti dont l'écriture renvoie faux (déjà noté) est journalisé ; un statut non delivered, non", async () => {
  expect((await pass({ isRecorded: false })).lines).toEqual([
    "[DeliverPushNotifications] delivery already recorded after a sent push: user 1, motive quiz_prep",
  ])
  expect((await pass({ isRecorded: false, answers: ["gone"] })).lines).toEqual([])
})

test("second passage : le motif le plus urgent déjà envoyé, le suivant part", async () => {
  const candidates = [candidate({ motive: "assignment_due", key: "due" }), candidate({ key: "quiz" })]
  const first = await pass({ candidates })
  const second = await pass({ candidates, sent: [[1, "assignment_due", "due"]], now: after(15) })

  expect(first.tally).toEqual({ delivered: 1 })
  expect(second).toMatchObject({ tally: { delivered: 1 }, rows: [[1, "quiz_prep", "quiz", "delivered"]] })
  expect(second.calls).toHaveLength(1)
})

const exercise = (key: string, material: string, count: number, validUntil: Date | null = null) =>
  new PushCandidate({
    userId: 1,
    motive: "assignment_new",
    objectKey: key,
    url: `/students/classroom#devoir-${key}`,
    variables: { material, count },
    validUntil,
  })

test("un envoi groupé dont la première écriture échoue : les autres sont notées, la première erreur est signalée", async () => {
  const candidates = [exercise("a", "Maths", 2), exercise("b", "Anglais", 1), exercise("c", "SVT", 1)]
  const { calls, rows, reports, tally } = await pass({ candidates, unwritable: ["a", "c"] })

  expect(calls).toHaveLength(1)
  expect(rows).toEqual([[1, "assignment_new", "b", "delivered"]])
  expect(reports.map(({ error }) => error)).toEqual([new Error("écriture refusée : a")])
  expect(tally).toEqual({})
})

test("les exercices de plusieurs professeurs partent en une seule notification, et chacun est noté", async () => {
  const candidates = [exercise("a", "Maths", 2), exercise("b", "Anglais", 1), exercise("c", "Maths", 1)]
  const { tally, calls, rows } = await pass({ candidates })

  expect(tally).toEqual({ delivered: 1 })
  expect(calls).toEqual([[10, PushMessage.forAssignments(candidates, translate).with({ url: "/students/classroom?push=a" })]])
  expect(rows).toEqual(["a", "b", "c"].map((key) => [1, "assignment_new", key, "delivered"]))
})

test("un exercice déjà annoncé, expiré ou retiré entre-temps n'entre pas dans le groupe", async () => {
  const [told, old, gone, fresh] = ["told", "old", "gone", "fresh"].map((key) => exercise(key, "SVT", 1, key === "old" ? after(-1) : null))
  if (!told || !old || !gone || !fresh) throw new Error("exercices manquants")
  const { calls, rows } = await pass({
    candidates: [told, old, gone, fresh],
    reread: [told, old, fresh],
    sent: [[1, "assignment_new", "told"]],
  })

  expect(rows).toEqual([[1, "assignment_new", "fresh", "delivered"]])
  expect(calls).toMatchObject([[10, { url: "/students/classroom?push=fresh#devoir-fresh" }]])
})

test.each<[string, Options]>([
  ["trois notifications d'exercices déjà reçues ce jour", { exerciseCount: { "2026-11-18": 3 }, lastExerciseAt: after(-300) }],
  ["une notification d'exercices reçue il y a moins de 2 h", { exerciseCount: { "2026-11-18": 1 }, lastExerciseAt: after(-119) }],
])("%s : les exercices attendent, un autre motif part", async (_case, limits) => {
  const waiting = await pass({ candidates: [exercise("a", "Maths", 1)], ...limits })
  expect({ tally: waiting.tally, calls: waiting.calls, rows: waiting.rows }).toEqual({ tally: {}, ...NOTHING })

  const { rows } = await pass({ candidates: [exercise("a", "Maths", 1), candidate({ motive: "result", key: "r" })], ...limits })
  expect(rows).toEqual([[1, "result", "r", "delivered"]])
})

test("le lendemain, ce qui a attendu part ensemble", async () => {
  const candidates = [exercise("a", "Maths", 1), exercise("b", "SVT", 1)]
  const limits = { exerciseCount: { "2026-11-18": 3 }, lastExerciseAt: NOON }

  expect((await pass({ candidates, ...limits, now: utc(2026, 11, 19, 0, 15) })).rows).toEqual([])
  expect((await pass({ candidates, ...limits, now: utc(2026, 11, 19, 6) })).rows).toHaveLength(2)
})

test("un groupe que le navigateur n'a pas reçu reste à envoyer en entier", async () => {
  const { tally, rows } = await pass({ candidates: [exercise("a", "Maths", 1), exercise("b", "SVT", 1)], answers: ["retry"] })

  expect(tally).toEqual({ retry: 1 })
  expect(rows).toEqual(["a", "b"].map((key) => [1, "assignment_new", key, "retry"]))
})
