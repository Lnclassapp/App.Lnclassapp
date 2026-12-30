import { randomBytes } from "node:crypto"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import type { Invitation } from "@lnclass/domain/identity/entities/invitation"
import type { Result } from "@lnclass/domain/shared/result"
import { expect, it } from "vitest"
import { InvitationRepository } from "#server/infrastructure/identity/repositories/invitation-repository.ts"
import { AT, after, count, DAY, MINUTE, person, schoolAdmin, withDatabase } from "./support.ts"

const repository = new InvitationRepository()
const EXPIRES = after(3 * DAY)
const digest = () => randomBytes(32).toString("hex")
const invite = async ({ contact = "0701020304", expiresAt = EXPIRES } = {}) => {
  const invitedById = (await person("team")).id
  const input = { kind: "team", contact, teamRole: "content", invitedById, tokenDigest: digest(), expiresAt } as const
  return { invitedById, result: await repository.create(input) }
}
const unwrap = (result: Result<Invitation>): Invitation => {
  if (!result.ok) throw new Error(result.code)
  return result.value
}
const ids = async () => (await db().selectFrom("invitations").select("id").orderBy("id").execute()).map((row) => row.id)
const row = (id: number) => db().selectFrom("invitations").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

withDatabase()

it(
  "create garde une invitation d'équipe en attente",
  inRollback(async () => {
    const { invitedById, result } = await invite()
    const invitation = unwrap(result)
    expect(invitation).toMatchObject({ kind: "team", contact: "0701020304", teamRole: "content", invitedById, expiresAt: EXPIRES })
    expect(invitation.status({ now: AT })).toBe("pending")
  }),
)

it(
  "create garde une invitation de direction avec son établissement et sa fonction",
  inRollback(async () => {
    const school = await create("schools")
    const staff = { kind: "school_staff", teamRole: null, schoolId: school.id, position: "deputy" } as const
    const result = await repository.create({
      ...staff,
      contact: "0701020305",
      invitedById: null,
      tokenDigest: digest(),
      expiresAt: EXPIRES,
    })
    expect(unwrap(result)).toMatchObject(staff)
  }),
)

it(
  "une seconde invitation en attente du même numéro est un conflit, sans casser la transaction",
  inRollback(async () => {
    await invite()
    expect((await invite()).result).toMatchObject({ code: "conflict", errors: { contact: ["already_invited"] } })
    expect(await count("invitations")).toBe(1)
  }),
)

it(
  "revokeExpired libère le numéro de son invitation expirée : ni un autre numéro, ni une autre sorte, ni une invitation acceptée",
  inRollback(async () => {
    const expiresAt = after(-MINUTE)
    const expired = unwrap((await invite({ expiresAt })).result)
    const other = unwrap((await invite({ contact: "0701020399", expiresAt })).result)
    const staff = await create("invitations", {
      kind: "school_staff",
      team_role: null,
      school_id: (await create("schools")).id,
      position: "deputy",
      contact: "0701020304",
      expires_at: expiresAt,
    })
    const accepted = await create("invitations", { contact: "0701020304", expires_at: expiresAt, accepted_at: after(-2 * MINUTE) })
    const revoke = () => repository.revokeExpired({ kind: "team", contact: "0701020304", at: AT })
    expect(await revoke()).toBe(1)
    expect((await row(expired.id)).revoked_at).toEqual(AT)
    for (const { id } of [other, staff, accepted]) expect((await row(id)).revoked_at).toBeNull()
    expect((await invite()).result.ok).toBe(true)
    expect(await revoke()).toBe(0)
  }),
)

it(
  "findByTokenDigest trouve l'invitation, ou null ; markAccepted y inscrit le compte",
  inRollback(async () => {
    const { id, token_digest: tokenDigest } = await create("invitations")
    expect(await repository.findByTokenDigest({ tokenDigest: digest() })).toBeNull()
    const member = await person("team")
    expect(await repository.markAccepted({ id, userId: member.id, at: AT })).toBe(true)
    const found = await repository.findByTokenDigest({ tokenDigest })
    expect(found).toMatchObject({ id, acceptedAt: AT, acceptedUserId: member.id })
    expect(found?.status({ now: AT })).toBe("accepted")
  }),
)

it(
  "destroyAllFor retire l'invitation acceptée par le compte et celles à son numéro, pas celles qu'il a envoyées",
  inRollback(async () => {
    const admin = await schoolAdmin()
    const school = await create("schools")
    const staff = { kind: "school_staff", team_role: null, school_id: school.id, position: "deputy" }
    await create("invitations", { ...staff, contact: admin.contact ?? "", accepted_at: after(-DAY), accepted_user_id: admin.id })
    await create("invitations", { contact: admin.contact ?? "" })
    const sent = await create("invitations", { invited_by_id: admin.id })
    const other = await create("invitations")
    expect(await repository.destroyAllFor({ userId: admin.id, contact: admin.contact })).toBe(2)
    expect(await ids()).toEqual([sent.id, other.id])
  }),
)

it(
  "destroyAllFor d'un compte sans numéro ne retire que ce qu'il a accepté",
  inRollback(async () => {
    const member = await person("team")
    await create("invitations", { accepted_at: AT, accepted_user_id: member.id })
    const kept = await create("invitations")
    expect(await repository.destroyAllFor({ userId: member.id, contact: null })).toBe(1)
    expect(await ids()).toEqual([kept.id])
  }),
)
