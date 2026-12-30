import { inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { FollowUpSignalsQuery } from "#server/infrastructure/crm/queries/follow-up-signals-query.ts"
import {
  account,
  classroom,
  database,
  dayOf,
  daysAgo,
  exercised,
  followUp,
  interaction,
  pick,
  pupil,
  queriesOf,
  school,
  TODAY,
  teacher,
  teamMember,
  update,
} from "./support.ts"

database()
const query = new FollowUpSignalsQuery()

async function world() {
  const me = await teamMember({ team_role: "field", first_name: "Aya", last_name: "Koné" })
  const mine = () => query.mine({ userId: me.id, today: TODAY })
  return {
    me,
    mine,
    /** Une école dont je suis responsable. */
    owned: async (columns: Parameters<typeof account>[1] = {}, attributes: Parameters<typeof school>[0] = {}) => {
      const own = await school(attributes)
      await account(own.id, { owner_id: me.id, ...columns })
      return own
    },
    reasonsOf: async (schoolId: number) => (await mine()).rows.find((row) => row.schoolId === schoolId)?.reasons ?? [],
  }
}

test(
  "CA-15 : une relance ouverte échue donne « overdue » ; à venir ou faite, aucun signal",
  inRollback(async () => {
    const { me, owned, reasonsOf } = await world()
    const own = await owned()
    await followUp(own.id, me.id, { due_on: dayOf(1) })
    await followUp(own.id, me.id, { due_on: dayOf(-3), status: "done" })
    expect(await reasonsOf(own.id)).toEqual([])
    await followUp(own.id, me.id, { due_on: TODAY })
    expect(await reasonsOf(own.id)).toEqual(["overdue"])
  }),
)

test(
  "CA-16 : une activité il y a 20 jours et rien depuis donne « usage_lost »",
  inRollback(async () => {
    const { owned, reasonsOf } = await world()
    const own = await owned()
    await teacher({ school: own, attachedAt: daysAgo(1) })
    await exercised((await pupil((await classroom(own)).id)).id, 20)
    expect(await reasonsOf(own.id)).toEqual(["usage_lost"])
  }),
)

test(
  "CA-17 : « demo_done » sans échange depuis 8 jours donne « demo_stalled », qu'un échange récent efface",
  inRollback(async () => {
    const { owned, reasonsOf } = await world()
    const own = await owned({ stage: "demo_done" })
    await interaction(own.id, { occurred_at: daysAgo(8) })
    expect(await reasonsOf(own.id)).toEqual(["demo_stalled"])
    await interaction(own.id, { occurred_at: daysAgo(1) })
    expect(await reasonsOf(own.id)).toEqual([])
  }),
)

test(
  "CA-18 : un premier enseignant rattaché il y a 15 jours sans activité donne « registered_idle »",
  inRollback(async () => {
    const { owned, reasonsOf } = await world()
    const own = await owned()
    await teacher({ school: own, attachedAt: daysAgo(15) })
    expect(await reasonsOf(own.id)).toEqual(["registered_idle"])
  }),
)

test(
  "CA-19 : ni école désactivée, ni école « perdue »",
  inRollback(async () => {
    const { me, owned, mine } = await world()
    await followUp((await owned({}, { status: "inactive" })).id, me.id)
    await followUp((await owned({ stage: "lost", lost_reason: "price" })).id, me.id)
    expect(await mine()).toEqual({ rows: [], totalCount: 0, page: 1, pages: 1 })
  }),
)

test(
  "mes écoles, et celles dont une relance échue est à moi ; toute l'équipe les voit toutes, avec leur responsable",
  inRollback(async () => {
    const { me, owned, mine } = await world()
    const awa = await teamMember({ first_name: "Awa", last_name: "Bah" })
    const own = await owned()
    await followUp(own.id, me.id)
    const [elsewhere, given, orphan] = [await school(), await school(), await school()]
    for (const { id } of [elsewhere, given]) await account(id, { owner_id: awa.id })
    await followUp(elsewhere.id, awa.id)
    await followUp(given.id, me.id)
    await followUp(orphan.id, awa.id)

    const found = await mine()
    expect(pick(found.rows, "schoolId").sort()).toEqual([own.id, given.id].sort())
    expect(found.totalCount).toBe(2)
    const { rows } = await query.all({ today: TODAY })
    expect(new Map(rows.map((row) => [row.schoolId, row.ownerName]))).toEqual(
      new Map([
        [own.id, "Aya Koné"],
        [given.id, "Awa Bah"],
        [elsewhere.id, "Awa Bah"],
        [orphan.id, null],
      ]),
    )
  }),
)

test(
  "le plus de signaux d'abord, puis par nom, 25 par page, avec école et DRENA",
  inRollback(async () => {
    const { me, owned, mine } = await world()
    const two = await owned({}, { name: "Z école" })
    await update("drenas", two.drena_id, { name: "Abidjan 1" })
    await followUp(two.id, me.id)
    await teacher({ school: two, attachedAt: daysAgo(30) })
    for (let index = 10; index < 35; index++)
      await followUp((await owned({}, { name: `École ${44 - index}`, drena_id: two.drena_id })).id, me.id)

    const first = await mine()
    expect(first.rows[0]).toEqual({
      schoolId: two.id,
      schoolPublicId: two.public_id,
      schoolName: "Z école",
      drenaName: "Abidjan 1",
      ownerName: "Aya Koné",
      reasons: ["overdue", "registered_idle"],
    })
    expect([first.rows.length, first.rows[1]?.schoolName, first.totalCount, first.page, first.pages]).toEqual([25, "École 10", 26, 1, 2])
    const second = await query.mine({ userId: me.id, page: "2", today: TODAY })
    expect(pick(second.rows, "schoolName")).toEqual(["École 34"])
  }),
)

test(
  "autant de requêtes quel que soit le nombre d'écoles",
  inRollback(async () => {
    const { me, owned, mine } = await world()
    const seed = async () => {
      const own = await owned()
      await followUp(own.id, me.id)
      await teacher({ school: own })
    }
    await seed()
    const few = (await queriesOf(mine)).statements.length
    for (let index = 0; index < 4; index++) await seed()
    const many = await queriesOf(mine)
    expect([many.result.rows.length, many.statements.length]).toEqual([5, few])
  }),
)
