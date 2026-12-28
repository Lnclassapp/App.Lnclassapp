import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { AssignableMembersQuery } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { FollowUpsQuery } from "#server/infrastructure/crm/queries/follow-ups-query.ts"
import {
  account,
  classroom,
  database,
  dayOf,
  daysAgo,
  followUp,
  pick,
  pupil,
  queriesOf,
  school,
  schoolAdmin,
  teacher,
  teamMember,
  update,
} from "./support.ts"

database()
const query = new FollowUpsQuery()

async function world() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const own = await school({ name: "Lycée Classique", drena_id: drena.id })
  const me = await teamMember({ team_role: "field" })
  const awa = await teamMember({ first_name: "Awa", last_name: "Bah" })
  const schedule = (due_on: string, attributes: { assignee?: { id: number }; status?: string; schoolId?: number } = {}) => {
    const { assignee = me, schoolId = own.id, status = "open" } = attributes
    return followUp(schoolId, assignee.id, { due_on, status })
  }
  return { own, me, awa, schedule }
}

test(
  "forSchool : les relances ouvertes de l'école par échéance, avec destinataire, école et responsable",
  inRollback(async () => {
    const { own, awa, schedule } = await world()
    const later = await schedule("2026-11-09")
    const soon = await schedule("2026-11-06", { assignee: awa })
    await schedule("2026-11-06", { status: "done" })
    await schedule("2026-11-06", { schoolId: (await school()).id })

    const rows = await query.forSchool({ schoolId: own.id })
    expect(pick(rows, "publicId")).toEqual([soon.public_id, later.public_id])
    expect(rows[0]).toEqual({
      publicId: soon.public_id,
      schoolId: own.id,
      schoolPublicId: own.public_id,
      schoolName: "Lycée Classique",
      drenaName: "Abidjan 1",
      assigneePublicId: awa.public_id,
      assigneeName: "Awa Bah",
      assigneeAvailable: true,
      dueOn: "2026-11-06",
      reason: "Rappeler",
      ownerId: null,
    })
  }),
)

test(
  "mine : mes seules relances ouvertes, les échues d'abord ; 25 par page, une page hors bornes donne la plus proche",
  inRollback(async () => {
    const { me, awa, schedule } = await world()
    const fresh = await schedule("2026-11-12")
    const overdue = await schedule("2026-11-02")
    await schedule("2026-11-02", { assignee: awa })
    await schedule("2026-11-02", { status: "done" })
    const page = await query.mine({ userId: me.id })
    expect([pick(page.rows, "publicId"), page.totalCount, page.page, page.pages]).toEqual([[overdue.public_id, fresh.public_id], 2, 1, 1])

    for (let index = 0; index < 24; index++) await schedule(dayOf(index))
    const first = await query.mine({ userId: me.id, page: 1 })
    expect([first.rows.length, first.pages]).toEqual([25, 2])
    expect((await query.mine({ userId: me.id, page: 2 })).rows).toHaveLength(1)
    expect((await query.mine({ userId: me.id, page: 99 })).page).toBe(2)
    expect((await query.mine({ userId: me.id, page: ["x"] })).page).toBe(1)
  }),
)

test(
  "orphans : les relances ouvertes d'un destinataire anonymisé ou qui n'est plus admin ni field",
  inRollback(async () => {
    const { awa, schedule } = await world()
    const anonymized = await teamMember({ team_role: "field", anonymized_at: daysAgo(1) })
    const demoted = await teamMember({ team_role: "content" })
    const first = await schedule("2026-11-06", { assignee: anonymized })
    const second = await schedule("2026-11-08", { assignee: demoted })
    await schedule("2026-11-06", { assignee: awa })
    await schedule("2026-11-06", { assignee: anonymized, status: "done" })

    const { rows } = await query.orphans()
    expect(rows.map((row) => [row.publicId, row.assigneeAvailable])).toEqual([
      [first.public_id, false],
      [second.public_id, false],
    ])
  }),
)

test(
  "find et ownerId : la relance ouverte avec le responsable de l'école, null sans compte ni responsable",
  inRollback(async () => {
    const { own, me, awa, schedule } = await world()
    const { id, public_id: publicId } = await schedule("2026-11-06")
    const owner = async () => [(await query.find({ publicId }))?.ownerId, await query.ownerId({ schoolId: own.id })]
    expect(await owner()).toEqual([null, null])
    const saved = await account(own.id)
    expect(await owner()).toEqual([null, null])
    await update("crm_accounts", saved.id, { owner_id: awa.id })
    expect(await owner()).toEqual([awa.id, awa.id])

    expect(await query.find({ publicId: "inconnue" })).toBeNull()
    await update("crm_follow_ups", id, { status: "done", done_at: daysAgo(0), done_by_id: me.id })
    expect(await query.find({ publicId })).toBeNull()
  }),
)

test(
  "mine : deux requêtes quel que soit le nombre d'écoles",
  inRollback(async () => {
    const { me, schedule } = await world()
    for (let index = 0; index < 5; index++) await schedule("2026-11-06", { schoolId: (await school()).id })
    const { result, statements } = await queriesOf(() => query.mine({ userId: me.id }))
    expect([result.rows.length, statements.length]).toEqual([5, 2])
  }),
)

test(
  "membres à qui confier : admin et field non anonymisés, même sans second facteur, triés par nom affiché",
  inRollback(async () => {
    const own = await school()
    await teamMember({ team_role: "content" })
    await teamMember({ team_role: "field", anonymized_at: daysAgo(1) })
    await teacher({ school: own })
    await schoolAdmin(own)
    await pupil((await classroom(own)).id)
    const members = () => new AssignableMembersQuery().call()
    expect(await members()).toEqual([])

    const zoe = await teamMember({ team_role: "field", first_name: "Zoé", last_name: "Bamba" })
    const aya = await teamMember({ team_role: "admin", first_name: "Aya", last_name: "Kouassi" })
    expect(await members()).toEqual([
      { userId: aya.id, publicId: aya.public_id, name: "Aya Kouassi" },
      { userId: zoe.id, publicId: zoe.public_id, name: "Zoé Bamba" },
    ])
  }),
)
