import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { expect, it } from "vitest"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"
import { AT, after, MINUTE, person, schoolAdmin, teacher, withDatabase } from "../../identity/repositories/support.ts"

const repository = new StaffRepository()
/** Le verrou contourné : la lecture du chef ne voit rien, l'index partiel décide seul. */
class BlindRepository extends StaffRepository {
  override async isHeadTaken(): Promise<boolean> {
    return false
  }
}
const row = (userId: number) => db().selectFrom("school_staffs").selectAll().where("user_id", "=", userId).executeTakeFirst()
const direction = async () => (await person("school_admin")).id
const attach = (userId: number, schoolId: number, position: string, staffs: StaffRepository = repository) =>
  staffs.attach({ userId, schoolId, invitedById: null, position, at: AT })
const byCode = (userId: number, schoolId: number, position = "deputy") =>
  repository.attachByCode({ userId, schoolId, cap: 3, position, at: AT })

withDatabase()

it(
  "attach écrit le rattachement, daté, venu par invitation",
  inRollback(async () => {
    const [userId, school, inviter] = [await direction(), await create("schools"), await person("team")]
    const input = { userId, schoolId: school.id, invitedById: inviter.id, position: "educator", at: AT }
    expect(await repository.attach(input)).toBe("attached")
    const facts = { school_id: school.id, invited_by_id: inviter.id, created_at: AT, joined_via: "invitation", position: "educator" }
    expect(await row(userId)).toMatchObject(facts)
  }),
)

it(
  "ED-14 : attach refuse un second chef actif et n'écrit rien ; un second rattachement du même compte lève",
  inRollback(async () => {
    const school = await create("schools")
    const head = await schoolAdmin({ school, position: "head" })
    const userId = await direction()
    expect(await attach(userId, school.id, "head")).toBe("head_taken")
    expect(await row(userId)).toBeUndefined()
    await expect(attach(head.id, (await create("schools")).id, "deputy")).rejects.toSatisfy(isUniqueViolation)
  }),
)

it(
  "attachByCode rattache sous le plafond, par le code, sans invitant",
  inRollback(async () => {
    const [userId, school] = [await direction(), await create("schools")]
    expect(await byCode(userId, school.id, "secretary")).toBe("attached")
    expect(await row(userId)).toMatchObject({ joined_via: "code", invited_by_id: null, created_at: AT, position: "secretary" })
  }),
)

it(
  "ED-12 : attachByCode refuse un second chef ; un chef archivé ou d'une autre école ne compte pas",
  inRollback(async () => {
    const school = await create("schools")
    await schoolAdmin({ school, position: "head", archivedAt: AT })
    await schoolAdmin({ position: "head" })
    const [first, second] = [await direction(), await direction()]
    expect(await byCode(first, school.id, "head")).toBe("attached")
    expect(await byCode(second, school.id, "head")).toBe("head_taken")
    expect(await row(second)).toBeUndefined()
  }),
)

it(
  "isHeadTaken lit le chef actif de cette école, sauf le compte donné",
  inRollback(async () => {
    const [school, other] = [await create("schools"), await create("schools")]
    const head = await schoolAdmin({ school, position: "head" })
    await schoolAdmin({ school, position: "secretary" })
    expect(await repository.isHeadTaken({ schoolId: school.id })).toBe(true)
    expect(await repository.isHeadTaken({ schoolId: school.id, exceptUserId: head.id })).toBe(false)
    expect(await repository.isHeadTaken({ schoolId: other.id })).toBe(false)
  }),
)

it(
  "ED-23, ED-24 : setPosition change la fonction, refuse un second chef, ignore un compte archivé ou absent",
  inRollback(async () => {
    const school = await create("schools")
    const head = await schoolAdmin({ school, position: "head" })
    const { id: userId } = await schoolAdmin({ school, position: "secretary" })
    const set = (id: number, position: string) => repository.setPosition({ userId: id, position })
    expect(await set(userId, "educator")).toEqual(["set", "secretary"])
    expect(await set(userId, "educator")).toBe("unchanged")
    expect(await set(userId, "head")).toBe("head_taken")
    expect((await row(userId))?.position).toBe("educator")
    expect(await set(head.id, "head")).toBe("unchanged")
    expect(await set((await schoolAdmin({ school, archivedAt: AT })).id, "head")).toBe("not_found")
    expect(await set((await teacher()).id, "head")).toBe("not_found")
  }),
)

it(
  "ED-02 : verrou contourné, l'index partiel tranche : head_taken, sans exception, la transaction de l'appelant intacte",
  inRollback(async () => {
    const [school, blind] = [await create("schools"), new BlindRepository()]
    const former = await schoolAdmin({ school, position: "head", archivedAt: AT })
    const secretary = await schoolAdmin({ school, position: "secretary" })
    await schoolAdmin({ school, position: "head" })
    const userId = await direction()
    await transaction(async () => {
      expect(await attach(userId, school.id, "head", blind)).toBe("head_taken")
      expect(await blind.restore({ userId: former.id, cap: 3 })).toBe("head_taken")
      expect(await blind.setPosition({ userId: secretary.id, position: "head" })).toBe("head_taken")
      expect(await row(userId)).toBeUndefined()
    })
    expect((await row(former.id))?.archived_at).toEqual(AT)
    expect((await row(secretary.id))?.position).toBe("secretary")
  }),
)

it(
  "ID-02, ID-03 : le plafond ne compte que les comptes actifs venus par le code, de cette école",
  inRollback(async () => {
    const school = await create("schools")
    for (let index = 0; index < 2; index++) await schoolAdmin({ school, joinedVia: "code" })
    await schoolAdmin({ school, joinedVia: "code", archivedAt: AT })
    for (let index = 0; index < 4; index++) await schoolAdmin({ school })
    await schoolAdmin({ joinedVia: "code" })
    const [third, fourth] = [await direction(), await direction()]
    expect(await byCode(third, school.id)).toBe("attached")
    expect(await byCode(fourth, school.id)).toBe("cap_reached")
    expect(await row(fourth)).toBeUndefined()
  }),
)

it(
  "findByUserId et findByPublicId lisent le rattachement en entité, archivé ou non",
  inRollback(async () => {
    const [school, author] = [await create("schools"), await person("team")]
    const at = after(MINUTE)
    const admin = await schoolAdmin({ school, joinedVia: "code", archivedAt: at, archivedBy: author })
    const expected = new Staff({
      userId: admin.id,
      userPublicId: admin.public_id,
      schoolId: school.id,
      joinedVia: "code",
      joinedAt: AT,
      archivedAt: at,
      archivedById: author.id,
      position: "deputy",
    })
    expect(await repository.findByUserId({ userId: admin.id })).toEqual(expected)
    expect(await repository.findByPublicId({ publicId: admin.public_id })).toEqual(expected)
    expect(await repository.findByUserId({ userId: author.id })).toBeNull()
    expect(await repository.findByPublicId({ publicId: "absent" })).toBeNull()
  }),
)

it(
  "archive date l'archivage et son auteur une fois ; un second archivage n'écrit rien",
  inRollback(async () => {
    const school = await create("schools")
    const [admin, author] = [await schoolAdmin({ school }), await schoolAdmin({ school })]
    expect(await repository.archive({ userId: admin.id, byId: author.id, at: AT })).toBe(true)
    expect(await repository.archive({ userId: admin.id, byId: (await person("team")).id, at: after(MINUTE) })).toBe(false)
    expect(await repository.archive({ userId: (await teacher()).id, byId: author.id, at: AT })).toBe(false)
    expect(await row(admin.id)).toMatchObject({ archived_at: AT, archived_by_id: author.id })
  }),
)

it(
  "restore ramène un compte archivé, refuse une arrivée par le code au-delà du plafond, jamais une invitation",
  inRollback(async () => {
    const school = await create("schools")
    const arrived = await schoolAdmin({ school, joinedVia: "code", archivedAt: AT })
    const invited = await schoolAdmin({ school, archivedAt: AT })
    const places = []
    for (let index = 0; index < 3; index++) places.push(await schoolAdmin({ school, joinedVia: "code" }))
    const restore = (userId: number) => repository.restore({ userId, cap: 3 })
    expect(await restore(arrived.id)).toBe("cap_reached")
    expect((await row(arrived.id))?.archived_at).toEqual(AT)
    expect(await restore(invited.id)).toBe("restored")
    expect(await row(invited.id)).toMatchObject({ archived_at: null, archived_by_id: null })
    expect(await restore(invited.id)).toBe("not_archived")
    expect(await restore((await teacher()).id)).toBe("not_archived")
    await repository.delete({ userId: places[0]?.id ?? 0 })
    expect(await restore(arrived.id)).toBe("restored")
  }),
)

it(
  "ED-25 : la restauration d'un ancien chef est refusée tant qu'un autre est actif ; un rattachement supprimé est not_archived",
  inRollback(async () => {
    const school = await create("schools")
    const former = await schoolAdmin({ school, position: "head", archivedAt: AT })
    await schoolAdmin({ school, position: "head" })
    expect(await repository.restore({ userId: former.id, cap: 3 })).toBe("head_taken")
    expect((await row(former.id))?.archived_at).toEqual(AT)
    await repository.delete({ userId: former.id })
    expect(await repository.restore({ userId: former.id, cap: 3 })).toBe("not_archived")
  }),
)

it(
  "claimForPurge n'est vrai que pour un compte encore archivé avant l'échéance",
  inRollback(async () => {
    const claim = (userId: number) => repository.claimForPurge({ userId, before: AT })
    expect(await claim((await schoolAdmin({ archivedAt: after(-2 * MINUTE) })).id)).toBe(true)
    expect(await claim((await schoolAdmin({ archivedAt: AT })).id)).toBe(false)
    expect(await claim((await schoolAdmin()).id)).toBe(false)
    expect(await claim((await teacher()).id)).toBe(false)
  }),
)

it(
  "archivedBefore liste les comptes archivés strictement avant, le plus ancien d'abord ; delete retire le rattachement",
  inRollback(async () => {
    const old = await schoolAdmin({ archivedAt: after(-2 * MINUTE) })
    const older = await schoolAdmin({ archivedAt: after(-4 * MINUTE) })
    await schoolAdmin({ archivedAt: AT })
    await schoolAdmin()
    expect((await repository.archivedBefore({ at: AT })).map((staff) => staff.userId)).toEqual([older.id, old.id])
    await repository.delete({ userId: old.id })
    expect(await row(old.id)).toBeUndefined()
  }),
)
