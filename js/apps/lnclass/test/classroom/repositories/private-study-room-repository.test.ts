import { createHash } from "node:crypto"
import { db } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { PrivateStudyRoomPolicy } from "@lnclass/domain/classroom/policies/private-study-room-policy"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import type { Result } from "@lnclass/domain/shared/result"
import { afterAll, beforeAll, expect, it } from "vitest"
import {
  type PrivateStudyRoomInvitation,
  PrivateStudyRoomRepository,
} from "#server/infrastructure/classroom/repositories/private-study-room-repository.ts"
import { countOf, later, at as now, type UserRow } from "./support.ts"

const repository = new PrivateStudyRoomRepository()
const policy = PrivateStudyRoomPolicy.manage
const HOUR_LATER = later(0, 1)

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

const actor = (user: UserRow, role = "student") => new Actor({ userId: user.id, role })

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code}`)
  return result.value
}

type World = { owner: UserRow; guest: UserRow; roomId: string; issue: (o?: IssueOptions) => Promise<{ code: string; publicId: string }> }
type IssueOptions = { role?: "student" | "teacher"; guestName?: string; expiresAt?: Date }

const scenario = (run: (world: World) => Promise<void>) =>
  inRollback(async () => {
    const [owner, guest] = [await create("users"), await create("users")]
    const { publicId: roomId } = unwrap(await repository.create({ ownerId: owner.id, name: "Maths" }))
    const issue = async ({ role = "student", guestName, expiresAt = later(1) }: IssueOptions = {}) => {
      const issued = unwrap(await repository.issue({ actor: actor(owner), roomId, role, guestName: guestName ?? null, expiresAt, policy }))
      return { code: issued.code, publicId: issued.invitation.publicId }
    }
    await run({ owner, guest, roomId, issue })
  })

const redeem = (code: string, by: Actor | null, from = repository) => from.redeem({ code, actor: by, at: now })
const join = async ({ issue, guest }: World, user = guest) => unwrap(await redeem((await issue()).code, actor(user)))

const invitationRow = (publicId: string) =>
  db().selectFrom("private_study_room_invitations").selectAll().where("public_id", "=", publicId).executeTakeFirstOrThrow()
const membershipRow = (user: UserRow) =>
  db().selectFrom("private_study_room_memberships").selectAll().where("student_id", "=", user.id).executeTakeFirstOrThrow()
const update = (by: UserRow, roomId: string, member: UserRow, operation: string) =>
  repository.updateMember({ actor: actor(by), roomId, studentPublicId: member.public_id, operation, at: now })

it(
  "create écrit la salle de son propriétaire",
  scenario(async ({ owner, roomId }) => {
    const room = await db().selectFrom("private_study_rooms").selectAll().executeTakeFirstOrThrow()
    expect(room).toMatchObject({ public_id: roomId, owner_id: owner.id, name: "Maths" })
  }),
)

it(
  "un code de 16 caractères pour un élève, de 48 pour un professeur, gardé en empreinte seulement",
  scenario(async ({ issue }) => {
    const student = await issue()
    const teacher = await issue({ role: "teacher", guestName: "Mme Durand" })
    expect(student.code).toMatch(/^[0-9a-f]{16}$/)
    expect(teacher.code).toMatch(/^[0-9a-f]{48}$/)
    const digest = createHash("sha256").update(student.code).digest("hex")
    expect(await invitationRow(student.publicId)).toMatchObject({ code_digest: digest, role: "student", guest_name: null })
    expect(await invitationRow(teacher.publicId)).toMatchObject({ role: "teacher", guest_name: "Mme Durand" })
  }),
)

it(
  "issue est refusé à un inconnu et pour une salle inconnue",
  scenario(async ({ owner, guest, roomId }) => {
    for (const [user, room] of [
      [guest, roomId],
      [owner, "inconnue"],
    ] as const) {
      const input = { actor: actor(user), roomId: room, role: "student" as const, guestName: null, expiresAt: later(1), policy }
      expect(await repository.issue(input)).toMatchObject({ code: "not_found" })
    }
    expect(await countOf("private_study_room_invitations")).toBe(0)
  }),
)

it(
  "invitationFor ignore un code mal formé, inconnu, révoqué ou expiré",
  scenario(async ({ owner, roomId, issue }) => {
    const valid = await issue()
    const revoked = await issue()
    await repository.revokeInvitation({ actor: actor(owner), roomId, invitationId: revoked.publicId, at: now })
    const expired = await issue({ expiresAt: new Date(now.getTime() - 1000) })
    const found = await repository.invitationFor({ code: valid.code, at: now })
    expect(found).toMatchObject({ publicId: valid.publicId, room: { publicId: roomId, name: "Maths", ownerId: owner.id } })
    for (const code of ["pas-un-code", "a".repeat(16), revoked.code, expired.code]) {
      expect(await repository.invitationFor({ code, at: now })).toBeNull()
    }
  }),
)

it(
  "un élève s'inscrit une seule fois, le propriétaire jamais",
  scenario(async ({ owner, guest, issue }) => {
    // Une invitation plus ancienne, expirée, ne compte pas pour celle-ci.
    await issue({ expiresAt: new Date(now.getTime() - 1000) })
    const { code } = await issue()
    for (const user of [guest, guest, owner]) expect((await redeem(code, actor(user))).ok).toBe(true)
    const members = await db().selectFrom("private_study_room_memberships").select("student_id").execute()
    expect(members).toEqual([{ student_id: guest.id }])
  }),
)

it(
  "redeem refuse un code inconnu, un visiteur, un compte enseignant et un membre retiré",
  scenario(async (world) => {
    const { guest, issue } = world
    const { code } = await issue()
    expect(await redeem("a".repeat(16), actor(guest))).toMatchObject({ code: "not_found" })
    expect(await redeem(code, null)).toMatchObject({ code: "forbidden" })
    expect(await redeem(code, actor(guest, "teacher"))).toMatchObject({ code: "forbidden" })
    await join(world)
    await db().updateTable("private_study_room_memberships").set({ revoked_at: now }).execute()
    expect(await redeem(code, actor(guest))).toMatchObject({ code: "forbidden" })
  }),
)

it(
  "un code révoqué pendant sa lecture est introuvable",
  scenario(async ({ owner, guest, roomId, issue }) => {
    const { code, publicId } = await issue()
    class Raced extends PrivateStudyRoomRepository {
      override async invitationFor(input: { code: string; at: Date }): Promise<PrivateStudyRoomInvitation | null> {
        const read = await super.invitationFor(input)
        await this.revokeInvitation({ actor: actor(owner), roomId, invitationId: publicId, at: now })
        return read
      }
    }
    expect(await redeem(code, actor(guest), new Raced())).toMatchObject({ code: "not_found" })
    expect(await countOf("private_study_room_memberships")).toBe(0)
  }),
)

it(
  "l'invitation d'un professeur ne sert qu'une fois",
  scenario(async ({ issue }) => {
    const { code, publicId } = await issue({ role: "teacher", guestName: "Mme Durand" })
    expect((await redeem(code, null)).ok).toBe(true)
    expect((await invitationRow(publicId)).activated_at).toEqual(now)
    expect(await redeem(code, null)).toMatchObject({ code: "not_found" })
  }),
)

it(
  "revokeInvitation révoque une fois et garde la première date",
  scenario(async ({ owner, roomId, issue }) => {
    const { publicId } = await issue()
    const revoke = (invitationId: string, at: Date) => repository.revokeInvitation({ actor: actor(owner), roomId, invitationId, at })
    expect((await revoke(publicId, now)).ok).toBe(true)
    expect((await revoke(publicId, HOUR_LATER)).ok).toBe(true)
    expect((await invitationRow(publicId)).revoked_at).toEqual(now)
    expect(await revoke("inconnue", now)).toMatchObject({ code: "not_found" })
  }),
)

it(
  "updateMember nomme, destitue et retire pour le propriétaire",
  scenario(async (world) => {
    const { owner, guest, roomId } = world
    await join(world)
    expect((await update(owner, roomId, guest, "promote")).ok).toBe(true)
    expect((await membershipRow(guest)).admin).toBe(true)
    expect((await update(owner, roomId, guest, "demote")).ok).toBe(true)
    expect((await membershipRow(guest)).admin).toBe(false)
    expect(await update(owner, roomId, guest, "explode")).toMatchObject({ code: "invalid" })
    expect((await update(owner, roomId, guest, "remove")).ok).toBe(true)
    expect((await membershipRow(guest)).revoked_at).toEqual(now)
    expect(await update(owner, roomId, guest, "remove")).toMatchObject({ code: "not_found" })
  }),
)

it(
  "un membre gestionnaire retire, mais ne nomme pas",
  scenario(async (world) => {
    const { owner, guest, roomId } = world
    const other = await create("users")
    await join(world)
    await join(world, other)
    await update(owner, roomId, guest, "promote")
    expect(await update(guest, roomId, other, "promote")).toMatchObject({ code: "forbidden" })
    expect((await update(guest, roomId, other, "remove")).ok).toBe(true)
    expect((await membershipRow(other)).revoked_at).toEqual(now)
  }),
)

it(
  "chaque geste agit sur sa salle, jamais sur une autre",
  inRollback(async () => {
    const [stranger, owner, guest] = [await create("users"), await create("users"), await create("users")]
    // L'autre salle existe en premier : une lecture sans filtre tomberait sur elle.
    const other = unwrap(await repository.create({ ownerId: stranger.id, name: "Histoire" }))
    const room = unwrap(await repository.create({ ownerId: owner.id, name: "Maths" }))
    const issue = { actor: actor(owner), roomId: room.publicId, role: "student", guestName: null, expiresAt: later(1), policy } as const

    const { invitation, code } = unwrap(await repository.issue(issue))
    expect(invitation.roomPublicId).toBe(room.publicId)
    expect(unwrap(await redeem(code, actor(guest))).room).toMatchObject({ id: room.id, name: "Maths", ownerId: owner.id })
    expect(await membershipRow(guest)).toMatchObject({ private_study_room_id: room.id })
    expect((await update(owner, room.publicId, guest, "promote")).ok).toBe(true)
    // La propriétaire d'une salle ne peut rien dans la salle d'une autre.
    expect(await repository.issue({ ...issue, roomId: other.publicId })).toMatchObject({ ok: false, code: "not_found" })
    expect(await update(owner, other.publicId, guest, "remove")).toMatchObject({ ok: false, code: "not_found" })
  }),
)

it(
  "une élève membre de deux salles : inscrire, nommer, retirer et révoquer ne touchent que la salle visée",
  scenario(async (world) => {
    const { owner, guest, roomId } = world
    const [stranger, neighbour] = [await create("users"), await create("users")]
    const other = unwrap(await repository.create({ ownerId: stranger.id, name: "Histoire" }))
    const input = { actor: actor(stranger), roomId: other.publicId, role: "student", guestName: null, expiresAt: later(1), policy } as const
    const foreign = unwrap(await repository.issue(input))
    unwrap(await redeem(foreign.code, actor(guest)))
    // Déjà membre ailleurs, et même retirée ailleurs : elle s'inscrit quand même ici.
    expect((await update(stranger, other.publicId, guest, "remove")).ok).toBe(true)
    await join(world)
    await join(world, neighbour)

    expect(await update(owner, other.publicId, guest, "promote")).toMatchObject({ code: "not_found" })
    expect((await update(owner, roomId, guest, "promote")).ok).toBe(true)
    const members = await db()
      .selectFrom("private_study_room_memberships")
      .innerJoin("private_study_rooms as room", "room.id", "private_study_room_id")
      .select(["room.public_id as room", "student_id as student", "admin", "revoked_at as revoked"])
      .orderBy("private_study_room_memberships.id")
      .execute()
    expect(members).toEqual([
      { room: other.publicId, student: guest.id, admin: false, revoked: now },
      { room: roomId, student: guest.id, admin: true, revoked: null },
      { room: roomId, student: neighbour.id, admin: false, revoked: null },
    ])
    // Retirée ailleurs, elle n'est plus membre là-bas : sa présence ici n'y change rien.
    expect(await update(stranger, other.publicId, guest, "remove")).toMatchObject({ code: "not_found" })

    const invitationId = foreign.invitation.publicId
    expect(await repository.revokeInvitation({ actor: actor(owner), roomId, invitationId, at: now })).toMatchObject({ code: "not_found" })
    expect((await invitationRow(invitationId)).revoked_at).toBeNull()
  }),
)
