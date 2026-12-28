import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import type { JoinRequest } from "@lnclass/domain/school/entities/join-request"
import type { Result } from "@lnclass/domain/shared/result"
import { expect, it } from "vitest"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"
import { AT, addTeacherSchool, person, teacher, withDatabase } from "../../identity/repositories/support.ts"

const repository = new JoinRequestRepository()
const setup = async () => {
  const [school, user] = [await create("schools"), await teacher({ school: null, first_name: "Awa", last_name: "Koné" })]
  const ask = (schoolId = school.id, maxPending = 5) => repository.create({ teacherId: user.id, schoolId, at: AT, maxPending })
  return { school, user, team: await person("team"), ask }
}
const unwrap = (result: Result<JoinRequest>): JoinRequest => {
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const row = (id: number) => db().selectFrom("school_join_requests").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const attachments = (teacherId: number) =>
  db().selectFrom("teacher_schools").select(["school_id", "primary", "created_at"]).where("teacher_id", "=", teacherId).execute()

withDatabase()

it(
  "une demande en attente par enseignant, relue par son publicId avec le nom de l'enseignant",
  inRollback(async () => {
    const { school, user, ask } = await setup()
    const created = unwrap(await ask())
    expect(created).toMatchObject({ teacherId: user.id, schoolId: school.id, status: "pending", teacherName: "Awa Koné" })
    expect(created.publicId).toHaveLength(14)
    expect(await repository.findByPublicId({ publicId: created.publicId })).toEqual(created)
    expect(await ask((await create("schools")).id)).toMatchObject({ code: "conflict", errors: {} })
    expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
  }),
)

it(
  "B2 : refuse au-delà du plafond de l'école ; les demandes décidées et les autres écoles ne comptent pas",
  inRollback(async () => {
    const { school, user, ask } = await setup()
    for (let index = 0; index < 2; index++) await create("school_join_requests", { school_id: school.id, status: "pending" })
    await create("school_join_requests", { school_id: school.id, status: "rejected", decided_at: AT })
    await create("school_join_requests", { status: "pending" })
    expect(await ask(school.id, 2)).toMatchObject({ code: "invalid", errors: { base: ["too_many_pending"] } })
    expect(await repository.pendingFor({ teacherId: user.id })).toBeNull()
    expect((await ask(school.id, 3)).ok).toBe(true)
  }),
)

it(
  "approve décide la demande et rattache l'enseignant à titre principal, une fois",
  inRollback(async () => {
    const { school, user, team, ask } = await setup()
    const { id } = unwrap(await ask())
    expect((await repository.approve({ id, decidedById: team.id, via: "team", at: AT })).ok).toBe(true)
    expect(await row(id)).toMatchObject({ status: "approved", decided_at: AT, decided_by_id: team.id, decided_via: "team", updated_at: AT })
    const attached = [{ school_id: school.id, primary: true, created_at: AT }]
    expect(await attachments(user.id)).toEqual(attached)
    const second = await repository.approve({ id, decidedById: team.id, via: "sponsor", at: AT })
    expect(second).toMatchObject({ code: "conflict", errors: { base: ["already_decided"] } })
    expect(await attachments(user.id)).toEqual(attached)
  }),
)

it(
  "B-014 : approuver un enseignant rattaché entre-temps est un conflit, la demande reste en attente",
  inRollback(async () => {
    const { user, team, ask } = await setup()
    const { id } = unwrap(await ask())
    await addTeacherSchool(user, await create("schools"), { primary: true })
    const refused = await repository.approve({ id, decidedById: team.id, via: "team", at: AT })
    expect(refused).toMatchObject({ code: "conflict", errors: { base: ["already_attached"] } })
    expect((await row(id)).status).toBe("pending")
  }),
)

it(
  "pendingFor ne lit que la demande en attente de l'enseignant (ADR-0071 §4.5)",
  inRollback(async () => {
    const { user, team, ask } = await setup()
    const created = unwrap(await ask())
    expect(await repository.pendingFor({ teacherId: user.id })).toEqual(created)
    await repository.reject({ id: created.id, decidedById: team.id, at: AT })
    expect(await repository.pendingFor({ teacherId: user.id })).toBeNull()
    expect(await repository.pendingFor({ teacherId: (await teacher({ school: null })).id })).toBeNull()
  }),
)

it(
  "reject décide la demande sans rattacher personne, une fois",
  inRollback(async () => {
    const { user, team, ask } = await setup()
    const { id } = unwrap(await ask())
    const reject = () => repository.reject({ id, decidedById: team.id, at: AT })
    expect((await reject()).ok).toBe(true)
    expect(await row(id)).toMatchObject({ status: "rejected", decided_via: "team" })
    expect(await attachments(user.id)).toEqual([])
    expect(await reject()).toMatchObject({ code: "conflict", errors: { base: ["already_decided"] } })
  }),
)
