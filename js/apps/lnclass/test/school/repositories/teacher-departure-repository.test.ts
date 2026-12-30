import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { TeacherDeparture } from "@lnclass/domain/school/entities/teacher-departure"
import { expect, it } from "vitest"
import { TeacherDepartureRepository } from "#server/infrastructure/school/repositories/teacher-departure-repository.ts"
import { AT, after, DAY, schoolAdmin, teacher, withDatabase } from "../../identity/repositories/support.ts"

const repository = new TeacherDepartureRepository()
const setup = async () => {
  const school = await create("schools")
  return { schoolId: school.id, teacherId: (await teacher({ school: null })).id, adminId: (await schoolAdmin({ school })).id }
}
type Setup = Awaited<ReturnType<typeof setup>>
const record = ({ adminId, ...couple }: Setup) => repository.record({ ...couple, detachedById: adminId, at: AT })
const closed = ({ teacherId, schoolId, adminId }: Setup) =>
  create("teacher_school_departures", {
    ...{ teacher_id: teacherId, school_id: schoolId, detached_by_id: adminId, detached_at: AT },
    ...{ reinstated_by_id: adminId, reinstated_at: after(DAY) },
  })
const row = (id: number) => db().selectFrom("teacher_school_departures").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

withDatabase()

it(
  "record inscrit un départ ouvert et le rend en entité",
  inRollback(async () => {
    const given = await setup()
    const departure = await record(given)
    const { teacherId, schoolId, adminId } = given
    const open = { teacherId, schoolId, detachedById: adminId, detachedAt: AT, reinstatedById: null, reinstatedAt: null }
    expect(departure).toEqual(new TeacherDeparture({ id: departure.id, ...open }))
    expect(departure.isOpen).toBe(true)
    expect(await repository.openFor(given)).toEqual(departure)
  }),
)

it(
  "openFor lit le départ ouvert de ce couple, et rien pour un autre établissement ou un départ clos",
  inRollback(async () => {
    const given = await setup()
    await closed(given)
    expect(await repository.openFor(given)).toBeNull()
    const open = await record(given)
    expect((await repository.openFor(given))?.id).toBe(open.id)
    expect(await repository.openFor({ ...given, schoolId: (await create("schools")).id })).toBeNull()
    expect(await repository.openFor({ ...given, teacherId: (await teacher({ school: null })).id })).toBeNull()
  }),
)

it(
  "close pose la réintégration, et le couple n'a plus de départ ouvert",
  inRollback(async () => {
    const given = await setup()
    const { id } = await record(given)
    await repository.close({ id, reinstatedById: given.adminId, at: after(DAY) })
    expect(await repository.openFor(given)).toBeNull()
    expect(await row(id)).toMatchObject({ reinstated_by_id: given.adminId, reinstated_at: after(DAY) })
  }),
)

it(
  "close ne rouvre ni ne réécrit un départ déjà clos",
  inRollback(async () => {
    const given = await setup()
    const departure = await closed(given)
    await repository.close({ id: departure.id, reinstatedById: (await schoolAdmin()).id, at: AT })
    expect(await row(departure.id)).toEqual(departure)
  }),
)
