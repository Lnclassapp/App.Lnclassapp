import { inRollback } from "@lnclass/db/testing"
import { PushCandidate } from "@lnclass/domain/communication/entities/push-candidate"
import type { PushCandidatesPort } from "@lnclass/domain/communication/ports/push-candidates-port"
import { expect, test } from "vitest"
import { Announcement } from "#server/infrastructure/communication/queries/push-candidates/announcement.ts"
import { PushCandidates } from "#server/infrastructure/communication/queries/push-candidates.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import {
  actorOf,
  classroom,
  database,
  dismiss,
  HOUR,
  join,
  leave,
  MINUTE,
  message,
  queriesOf,
  school,
  schoolAdmin,
  teacher,
  teamMember,
} from "../support.ts"
import { ago, keys, NOW, sole, subscriber, unreachable, users } from "./support.ts"

database()
const candidates = (userIds?: number[]) => new Announcement().for({ now: NOW, ...(userIds && { userIds }) })
type Columns = Parameters<typeof message>[1]

async function world() {
  const own = await school()
  const troisieme = await classroom(own)
  const team = await teamMember()
  const announce = (columns: Columns = {}, author: Parameters<typeof message>[0] = team) =>
    message(author, { published_at: ago(HOUR), push_requested: true, ...columns })
  return { own, troisieme, awa: await subscriber(troisieme.id), team, announce }
}

test(
  "une annonce nationale de l'équipe : un candidat, /announcements, aucune variable, valable 48 h",
  inRollback(async () => {
    const { troisieme, awa, announce } = await world()
    const { public_id } = await announce({ title: "Maintenance ce soir" })
    expect(sole(await candidates())).toEqual({
      userId: awa.id,
      motive: "announcement",
      objectKey: `announcement:${public_id}`,
      url: "/announcements",
      variables: {},
      validUntil: ago(-47 * HOUR),
    })

    const ali = await subscriber(troisieme.id)
    expect(users(await candidates())).toEqual([awa.id, ali.id])
    expect(users(await candidates([ali.id]))).toEqual([ali.id])
  }),
)

test(
  "sans « Prévenir les élèves », d'un enseignant ou d'une direction, trop ancienne, close ou à venir : rien",
  inRollback(async () => {
    const { own, announce } = await world()
    expect(await candidates()).toEqual([])
    await announce({ push_requested: false })
    await announce({}, await teacher({ school: own }))
    await announce({ school_id: own.id }, await schoolAdmin(own))
    await announce({ published_at: ago(49 * HOUR) })
    await announce({ status: "withdrawn" })
    await announce({ status: "draft" })
    await announce({ ends_at: ago(MINUTE) })
    await announce({ published_at: ago(-HOUR) })

    expect(await candidates()).toEqual([])
  }),
)

test(
  "masquée par l'élève, elle reste pour un autre ; un élève injoignable n'a rien",
  inRollback(async () => {
    const { troisieme, awa, announce } = await world()
    const row = await announce()
    await dismiss(row.id, awa.id)
    await unreachable(troisieme.id)
    expect(await candidates()).toEqual([])

    const ali = await subscriber(troisieme.id)
    expect(users(await candidates())).toEqual([ali.id])
  }),
)

test(
  "parité avec la règle de lecture (ADR-0078) : audience, école, classes, élève sans classe",
  inRollback(async () => {
    const { own, troisieme, awa, team, announce } = await world()
    const elsewhere = await school()
    const [second, far] = [await classroom(own), await classroom(elsewhere)]
    const left = await subscriber(troisieme.id)
    await leave(left.id)
    const secondary = await subscriber()
    await join(second.id, secondary.id)
    const students = [awa, await subscriber(far.id), await subscriber(second.id), left, secondary, await subscriber()]
    await announce({ audience: "all" })
    await announce()
    await announce({ school_id: own.id })
    await announce({ school_id: elsewhere.id })
    await announce({ audience: "teachers" })
    await announce({ audience: "classrooms", classrooms: [troisieme] })
    await announce({ audience: "classrooms", classrooms: [second, far] })

    const rule = new ReadableMessages()
    const expected: string[] = []
    for (const student of students) {
      const reader = await rule.readerFor({ actor: await actorOf(student) })
      const scope = rule.scope({ reader, now: NOW }).where("messages.author_id", "=", team.id)
      for (const row of await scope.select("messages.public_id").execute()) expected.push(`${student.id} announcement:${row.public_id}`)
    }
    expect((await candidates()).map(({ userId, objectKey }) => `${userId} ${objectKey}`).sort()).toEqual(expected.sort())
    expect(expected.length).toBeGreaterThan(8)
  }),
)

test(
  "cinq lectures au plus, quel que soit le nombre d'élèves, de classes et d'annonces",
  inRollback(async () => {
    const { own, troisieme, announce } = await world()
    await announce({ audience: "classrooms", classrooms: [troisieme] })
    const cost = async () => (await queriesOf(() => candidates())).statements.length
    const few = await cost()
    for (let index = 0; index < 3; index++) await subscriber((await classroom(own)).id)
    await announce()
    await announce({ audience: "classrooms", classrooms: [await classroom(own)] })

    expect(await cost()).toBe(few)
    expect(few).toBeLessThanOrEqual(5)
  }),
)

test(
  "PushCandidates : sept sources, vides sans donnée ; il concatène ses sources et leur passe userIds",
  inRollback(async () => {
    expect(PushCandidates.SOURCES).toHaveLength(7)
    expect(await new PushCandidates().for({ now: NOW })).toEqual([])

    const source = (...ids: number[]): PushCandidatesPort => ({
      for: async ({ userIds }) =>
        ids
          .filter((id) => !userIds || userIds.includes(id))
          .map((id) => new PushCandidate({ userId: id, motive: "inactive", objectKey: `cle:${id}`, url: "/" })),
    })
    const composite = new PushCandidates({ sources: [source(1, 2), source(), source(3)] })
    expect(keys(await composite.for({ now: NOW }))).toEqual(["cle:1", "cle:2", "cle:3"])
    expect(users(await composite.for({ now: NOW, userIds: [2] }))).toEqual([2])
  }),
)
