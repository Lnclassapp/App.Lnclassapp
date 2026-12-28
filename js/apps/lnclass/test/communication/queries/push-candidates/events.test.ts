import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { Inactive } from "#server/infrastructure/communication/queries/push-candidates/inactive.ts"
import { LastActivity } from "#server/infrastructure/communication/queries/push-candidates/last-activity.ts"
import { Result } from "#server/infrastructure/communication/queries/push-candidates/result.ts"
import { Unfinished } from "#server/infrastructure/communication/queries/push-candidates/unfinished.ts"
import { badge } from "../../../assessment/queries/support.ts"
import { DAY, database, HOUR, MINUTE, queriesOf, student, teacher, update } from "../support.ts"
import {
  ago,
  attempt,
  completed,
  courseIn,
  exerciseIn,
  keys,
  NOW,
  preference,
  session,
  sole,
  subscribe,
  subscriber,
  unreachable,
  users,
} from "./support.ts"

database()
type Only = { now?: Date; userIds?: number[] }
const inactive = (only: Only = {}) => new Inactive().for({ now: NOW, ...only })
const result = (only: Only = {}) => new Result().for({ now: NOW, ...only })
const unfinished = (only: Only = {}) => new Unfinished().for({ now: NOW, ...only })

/** L'élève, avec une session du cours commencée à cette heure. */
async function begin(studentId: number, courseId: number, at: Date, status = "started") {
  return session(studentId, (await exerciseIn(courseId)).id, { status, started_at: at, completed_at: null })
}

test(
  "dernière activité : la plus récente de la session, de la réponse et de la lecture",
  inRollback(async () => {
    const awa = await student()
    const at = async () => (await new LastActivity().at({ userIds: [awa.id] })).get(awa.id)
    expect(await at()).toBeUndefined()

    const { id: courseId } = await courseIn("SVT")
    const row = await completed(awa.id, courseId, ago(4 * DAY))
    expect(await at()).toEqual(ago(4 * DAY))

    await update("question_attempts", (await attempt(row)).id, { answered_at: ago(2 * DAY) })
    expect(await at()).toEqual(ago(2 * DAY))

    await create("essential_reads", { student_id: awa.id, first_read_at: ago(3 * DAY), last_read_at: ago(DAY) })
    expect(await at()).toEqual(ago(DAY))
  }),
)

test(
  "dernière activité : ni compte anonymisé, ni enseignant ; aucun identifiant, aucune requête",
  inRollback(async () => {
    const [kone, gone] = [await teacher(), await student()]
    const { id: courseId } = await courseIn("SVT")
    await completed(gone.id, courseId, ago(DAY))
    await update("users", gone.id, { anonymized_at: NOW })

    expect(await new LastActivity().at({ userIds: [kone.id, gone.id] })).toEqual(new Map())
    const { result, statements } = await queriesOf(() => new LastActivity().at({ userIds: [] }))
    expect([result, statements]).toEqual([new Map(), []])
  }),
)

test(
  "inactif : aux paliers 3, 7 et 14 jours, comptés en dates, un candidat vers l'accueil, valable jusqu'au soir",
  inRollback(async () => {
    const { id: courseId } = await courseIn("SVT")
    const steps = [
      [3, "2026-11-15", "23:00:00"],
      [7, "2026-11-11", "23:59:00"],
      [14, "2026-11-04", "00:01:00"],
    ] as const
    for (const [step, day, time] of steps) {
      const awa = await subscriber()
      await begin(awa.id, courseId, new Date(`${day}T${time}Z`))
      expect(sole(await inactive({ userIds: [awa.id] }))).toEqual({
        userId: awa.id,
        motive: "inactive",
        objectKey: `inactive:${day}:${step}`,
        url: "/",
        variables: {},
        validUntil: new Date("2026-11-18T23:59:59.999Z"),
      })
    }
    expect(await inactive()).toHaveLength(3)
  }),
)

test(
  "inactif : entre deux paliers, après le dernier, sans activité ou injoignable, rien ; deux navigateurs, un candidat",
  inRollback(async () => {
    const { id: courseId } = await courseIn("SVT")
    expect(await inactive()).toEqual([])
    for (const days of [0, 1, 2, 4, 6, 8, 13, 15, 40]) await begin((await subscriber()).id, courseId, ago(days * DAY))
    for (const { id } of await unreachable()) await begin(id, courseId, ago(3 * DAY))
    await subscriber()
    expect(await inactive()).toEqual([])

    const awa = await subscriber()
    await begin(awa.id, courseId, ago(3 * DAY))
    await subscribe(awa.id)
    await preference(awa.id, { turned_off_at: null })
    expect(users(await inactive())).toEqual([awa.id])
  }),
)

test(
  "résultat : une copie hors ligne reçue il y a 3 h, un candidat copy valable 24 h après la réception",
  inRollback(async () => {
    const [awa, ali] = [await subscriber(), await subscriber()]
    const { id: courseId } = await courseIn("Anglais")
    const row = await completed(awa.id, courseId, ago(3 * HOUR), { received_at: ago(3 * HOUR) })
    expect(await result()).toEqual([
      {
        userId: awa.id,
        motive: "result",
        objectKey: `result:${row.public_id}`,
        url: `/sessions/${row.public_id}/result`,
        variables: { kind: "copy", material: "Anglais" },
        validUntil: ago(-21 * HOUR),
      },
    ])

    await completed(ali.id, courseId, ago(3 * HOUR), { received_at: ago(3 * HOUR) })
    expect(users(await result())).toEqual([awa.id, ali.id])
    expect(users(await result({ userIds: [ali.id] }))).toEqual([ali.id])
  }),
)

test(
  "ADR-0147 : une copie ou une médaille toute fraîche part sans délai ; passé 24 h, rien",
  inRollback(async () => {
    const { id: courseId } = await courseIn("Anglais")
    const awa = await subscriber()
    await completed(awa.id, courseId, ago(25 * HOUR), { received_at: ago(25 * HOUR) })
    const copy = await completed(awa.id, courseId, ago(5 * MINUTE), { received_at: ago(5 * MINUTE) })
    expect(keys(await result())).toEqual([`result:${copy.public_id}`])

    const ali = await subscriber()
    const medal = await completed(ali.id, courseId, ago(MINUTE / 2))
    await badge(medal, "gold", { awarded_at: ago(MINUTE / 2) })
    await badge(await completed((await subscriber()).id, courseId, ago(26 * HOUR)), "gold", { awarded_at: ago(26 * HOUR) })
    const expected = { objectKey: `result:${medal.public_id}`, variables: { kind: "medal", material: "Anglais" } }
    expect(sole(await result({ userIds: [ali.id] }))).toMatchObject(expected)
    expect(await result()).toHaveLength(2)
  }),
)

test(
  "résultat : la copie prime sur la médaille de la même session",
  inRollback(async () => {
    const { id: courseId } = await courseIn("Anglais")
    const row = await completed((await subscriber()).id, courseId, ago(4 * HOUR), { received_at: ago(4 * HOUR) })
    await badge(row, "gold", { awarded_at: ago(4 * HOUR) })

    expect(sole(await result()).variables.kind).toBe("copy")
  }),
)

test(
  "résultat : l'élève revenu depuis ou injoignable, rien ; la fermeture elle-même n'est pas un retour",
  inRollback(async () => {
    const { id: courseId } = await courseIn("Anglais")
    const at = ago(5 * HOUR)
    const [calm, returned] = [await subscriber(), await subscriber()]
    for (const { id } of [returned, ...(await unreachable())]) await completed(id, courseId, at, { received_at: at })
    await begin(returned.id, courseId, ago(HOUR))
    await badge(await completed(returned.id, courseId, at), "gold", { awarded_at: at })
    const kept = await completed(calm.id, courseId, new Date(at.getTime() + MINUTE), { received_at: at })

    expect(keys(await result())).toEqual([`result:${kept.public_id}`])
  }),
)

test(
  "résultat : sans événement, l'activité n'est pas lue ; sinon trois lectures quel que soit le nombre d'élèves",
  inRollback(async () => {
    const { id: courseId } = await courseIn("Anglais")
    const cost = async () => (await queriesOf(() => result())).statements.length
    expect([await result(), await cost()]).toEqual([[], 2])

    await completed((await subscriber()).id, courseId, ago(5 * HOUR), { received_at: ago(5 * HOUR) })
    expect(await cost()).toBe(3)
    for (let index = 0; index < 3; index++)
      await badge(await completed((await subscriber()).id, courseId, ago(5 * HOUR)), "gold", { awarded_at: ago(5 * HOUR) })
    expect(await cost()).toBe(3)
    expect(await result()).toHaveLength(4)
  }),
)

test(
  "session en plan : ouverte depuis 30 h, un candidat vers la session, valable 7 jours après son début",
  inRollback(async () => {
    const { id: courseId } = await courseIn("SVT")
    const [awa, ali] = [await subscriber(), await subscriber()]
    const row = await begin(awa.id, courseId, ago(30 * HOUR))
    expect(sole(await unfinished())).toEqual({
      userId: awa.id,
      motive: "unfinished",
      objectKey: `unfinished:${row.public_id}`,
      url: `/sessions/${row.public_id}`,
      variables: { material: "SVT" },
      validUntil: ago(30 * HOUR - 7 * DAY),
    })

    await begin(ali.id, courseId, ago(30 * HOUR))
    expect(users(await unfinished())).toEqual([awa.id, ali.id])
    expect(users(await unfinished({ userIds: [ali.id] }))).toEqual([ali.id])
  }),
)

test(
  "session en plan : moins de 24 h, 7 jours et plus, close, ou élève injoignable, rien",
  inRollback(async () => {
    const { id: courseId } = await courseIn("SVT")
    const awa = await subscriber()
    for (const hours of [23, 7 * 24, 10 * 24]) await begin(awa.id, courseId, ago(hours * HOUR))
    await completed(awa.id, courseId, ago(30 * HOUR))
    await begin(awa.id, courseId, ago(30 * HOUR), "abandoned")
    for (const { id } of await unreachable()) await begin(id, courseId, ago(30 * HOUR))

    expect(await unfinished()).toEqual([])
  }),
)

test(
  "session en plan : une réponse dans les 24 h l'écarte, une plus ancienne non ; une seule lecture",
  inRollback(async () => {
    const { id: courseId } = await courseIn("SVT")
    const awa = await subscriber()
    const [recent, old] = [await begin(awa.id, courseId, ago(40 * HOUR)), await begin(awa.id, courseId, ago(40 * HOUR))]
    await update("question_attempts", (await attempt(recent)).id, { answered_at: ago(2 * HOUR) })
    await update("question_attempts", (await attempt(old)).id, { answered_at: ago(30 * HOUR) })

    const { result, statements } = await queriesOf(() => unfinished())
    expect([keys(result), statements.length]).toEqual([[`unfinished:${old.public_id}`], 1])
  }),
)
