import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { SessionState } from "@lnclass/domain/identity/entities/session-state"
import { expect, it } from "vitest"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { AT, after, count, MINUTE, person, student, teacher, withDatabase } from "./support.ts"

const repository = new SessionRepository()
const digest = (letter: string) => letter.repeat(64)
const open = (user: { id: number }, letter = "d") =>
  repository.create({ userId: user.id, tokenDigest: digest(letter), ip: "10.0.0.1", userAgent: "Chrome", at: AT })
const find = (letter = "d") => repository.findByTokenDigest({ tokenDigest: digest(letter) })
const row = (id: number) => db().selectFrom("sessions").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

withDatabase()

it(
  "create garde l'empreinte et le client, puis la session se retrouve par elle",
  inRollback(async () => {
    const user = await student()
    const id = await open(user)
    expect(await find()).toEqual(
      new SessionState({
        id,
        userId: user.id,
        role: "student",
        createdAt: AT,
        lastSeenAt: AT,
        secondFactorVerifiedAt: null,
        secondFactorConfirmed: false,
      }),
    )
    expect(await row(id)).toMatchObject({ ip_address: "10.0.0.1", user_agent: "Chrome" })
    expect(await find("x")).toBeNull()
  }),
)

it(
  "un client trop long est coupé en caractères, une IP absente reste null",
  inRollback(async () => {
    const userAgent = "é😀".repeat(200)
    const id = await repository.create({ userId: (await student()).id, tokenDigest: digest("e"), ip: " ", userAgent, at: AT })
    const session = await row(id)
    expect([session.ip_address, [...(session.user_agent ?? "")].length]).toEqual([null, 255])
  }),
)

it(
  "la session d'un membre de l'équipe dit si le second facteur est confirmé",
  inRollback(async () => {
    const [confirmed, pending] = [await person("team"), await person("team")]
    await create("totp_credentials", { user_id: confirmed.id, confirmed_at: AT })
    await create("totp_credentials", { user_id: pending.id, confirmed_at: null })
    await open(confirmed, "a")
    await open(pending, "b")
    expect((await find("a"))?.secondFactorConfirmed).toBe(true)
    expect((await find("b"))?.secondFactorConfirmed).toBe(false)
  }),
)

it(
  "touch et markSecondFactorVerified datent la session, et elle seule",
  inRollback(async () => {
    const user = await person("team")
    const id = await open(user)
    // Un autre appareil du même compte, et un autre compte.
    await open(user, "e")
    await open(await person("team"), "f")
    expect(await repository.touch({ id, at: after(10 * MINUTE) })).toBe(true)
    expect((await find())?.lastSeenAt).toEqual(after(10 * MINUTE))
    expect((await find())?.isVerified).toBe(false)
    expect(await repository.markSecondFactorVerified({ id, at: after(11 * MINUTE) })).toBe(true)
    expect(await find()).toMatchObject({ isVerified: true, lastSeenAt: after(11 * MINUTE) })
    for (const letter of ["e", "f"]) expect(await find(letter)).toMatchObject({ isVerified: false, lastSeenAt: AT })
  }),
)

it(
  "destroy est idempotent ; destroyAllFor compte les sessions du compte",
  inRollback(async () => {
    const user = await student()
    const id = await open(user)
    await open(user, "f")
    await open(await student(), "g")
    expect(await repository.destroy({ id })).toBe(true)
    expect(await repository.destroy({ id })).toBe(true)
    expect(await repository.destroyAllFor({ userId: user.id })).toBe(1)
    expect(await count("sessions")).toBe(1)
  }),
)

it(
  "destroyAllExcept garde la session donnée du compte, et elle seule",
  inRollback(async () => {
    const user = await student()
    const keepId = await open(user)
    await open(user, "f")
    await open(user, "e")
    const other = await open(await student(), "g")
    expect(await repository.destroyAllExcept({ userId: user.id, keepId })).toBe(2)
    const left = await db().selectFrom("sessions").select("id").orderBy("id").execute()
    expect(left.map((session) => session.id)).toEqual([keepId, other])
    expect(await repository.destroyAllExcept({ userId: user.id, keepId })).toBe(0)
  }),
)

it(
  "setCurrentSchool : cette session seulement, relu avec elle ; révoquée entre-temps, rien n'est écrit (ADR-0094 §4.1)",
  inRollback(async () => {
    const school = await create("schools")
    const user = await teacher({ school })
    const [id, other] = [await open(user), await open(user, "f")]
    expect((await find())?.currentSchoolId).toBeNull()
    expect(await repository.setCurrentSchool({ id, schoolId: school.id })).toBe(1)
    expect((await find())?.currentSchoolId).toBe(school.id)
    expect((await row(other)).current_school_id).toBeNull()
    await repository.destroy({ id })
    expect(await repository.setCurrentSchool({ id, schoolId: school.id })).toBe(0)
  }),
)

it(
  "un établissement supprimé laisse la session sans établissement courant",
  inRollback(async () => {
    const school = await create("schools")
    const id = await open(await teacher({ school: null }))
    await repository.setCurrentSchool({ id, schoolId: school.id })
    await db().deleteFrom("schools").where("id", "=", school.id).execute()
    expect(await find()).toMatchObject({ id, currentSchoolId: null })
  }),
)
