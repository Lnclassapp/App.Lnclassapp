import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import type { AppChannel } from "@lnclass/domain/identity/ports/user-repository-port"
import { describe, expect, it } from "vitest"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { AT, addTeacherSchool, after, DAY, person, schoolAdmin, student, teacher, withDatabase } from "./support.ts"

const repository = new UserRepository()
const row = (id: number) => db().selectFrom("users").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
const actor = (userId: number, currentSchoolId: number | null = null) => repository.actorFor({ userId, currentSchoolId })
const signIn = async (contact: string | null, pin: string) => (await repository.authenticate({ contact: contact ?? "", pin }))?.id ?? null

withDatabase()

describe("UserRepository : lecture", () => {
  it(
    "find, findByPublicId et findByContact rendent le compte sans son PIN",
    inRollback(async () => {
      const record = await student({ last_name: "Kouassi", first_name: "Jean Marc", gender: "male", contact: "0102030405" })
      const found = [
        await repository.find({ id: record.id }),
        await repository.findByPublicId({ publicId: record.public_id }),
        await repository.findByContact({ contact: "0102030405" }),
      ]
      for (const user of found) {
        const fields = [user?.id, user?.publicId, user?.lastName, user?.firstName, user?.contact, user?.gender, user?.role, user?.teamRole]
        expect(fields).toEqual([record.id, record.public_id, "Kouassi", "Jean Marc", "0102030405", "male", "student", null])
        expect(JSON.stringify(user)).not.toContain(record.pin_digest)
      }
    }),
  )

  it(
    "un compte inconnu est null",
    inRollback(async () => {
      expect(await repository.find({ id: 0 })).toBeNull()
      expect(await repository.findByPublicId({ publicId: "inconnu" })).toBeNull()
      expect(await repository.findByContact({ contact: "0100000000" })).toBeNull()
    }),
  )
})

describe("UserRepository : écriture", () => {
  it(
    "markAppOpened date la colonne de son canal seulement, sur ce compte seulement (ADR-0082, ADR-0084)",
    inRollback(async () => {
      const [mine, other] = [await student(), await student()]
      const opened = async () => {
        const { app_opened_at, android_opened_at } = await row(mine.id)
        return [app_opened_at, android_opened_at]
      }
      expect(await repository.markAppOpened({ userId: mine.id, at: AT, channel: "android" })).toBe(true)
      expect(await opened()).toEqual([null, AT])
      expect(await repository.markAppOpened({ userId: mine.id, at: AT })).toBe(true)
      expect(await opened()).toEqual([AT, AT])
      expect((await row(mine.id)).updated_at).toEqual(mine.updated_at)
      expect((await row(other.id)).app_opened_at).toBeNull()
      await expect(repository.markAppOpened({ userId: mine.id, at: AT, channel: "ios" as AppChannel })).rejects.toThrow(RangeError)
    }),
  )

  it(
    "recordOrigin écrit l'origine du premier contact une fois, jamais deux",
    inRollback(async () => {
      const [mine, other] = [await student(), await student()]
      const [visitorId, second] = [crypto.randomUUID(), crypto.randomUUID()]
      const seenAt = new Date("2026-09-27T00:00:00Z")
      expect(await repository.recordOrigin({ userId: mine.id, source: "whatsapp", campaign: "bac", visitorId, seenAt })).toBe(true)
      const again = { userId: mine.id, source: "facebook", campaign: null, visitorId: second, seenAt: after(DAY, seenAt) }
      expect(await repository.recordOrigin(again)).toBe(true)
      expect(await row(mine.id)).toMatchObject({
        origin_source: "whatsapp",
        origin_campaign: "bac",
        origin_visitor_id: visitorId,
        origin_seen_at: seenAt,
        updated_at: mine.updated_at,
      })
      expect((await row(other.id)).origin_source).toBeNull()
    }),
  )

  it(
    "updateName remplace le nom et les prénoms, et ne date rien quand rien ne change",
    inRollback(async () => {
      const record = await student({ last_name: "Kouassi", first_name: "Aya" })
      expect(await repository.updateName({ userId: record.id, firstName: "Aya", lastName: "Kouassi" })).toBe(true)
      expect((await row(record.id)).updated_at).toEqual(record.updated_at)
      expect(await repository.updateName({ userId: record.id, firstName: "Aya Marie", lastName: "Koné" })).toBe(true)
      const renamed = await row(record.id)
      expect([renamed.last_name, renamed.first_name]).toEqual(["Koné", "Aya Marie"])
      expect(renamed.updated_at).not.toEqual(record.updated_at)
      await expect(repository.updateName({ userId: 0, firstName: "Aya", lastName: "Koné" })).rejects.toThrow()
    }),
  )

  it(
    "updateContact remplace le numéro de connexion",
    inRollback(async () => {
      const record = await student({ contact: "0102030405", pin: "1357" })
      expect((await repository.updateContact({ userId: record.id, contact: "0711223344" })).ok).toBe(true)
      expect(await signIn("0711223344", "1357")).toBe(record.id)
      expect(await repository.findByContact({ contact: "0102030405" })).toBeNull()
    }),
  )

  it(
    "updateContact vers un numéro pris est un conflit, n'écrit rien et laisse la transaction utilisable",
    inRollback(async () => {
      const record = await student({ contact: "0102030405" })
      await student({ contact: "0711223344" })
      const result = await repository.updateContact({ userId: record.id, contact: "0711223344" })
      expect(result).toMatchObject({ code: "conflict", errors: { contact: ["taken"] } })
      expect((await row(record.id)).contact).toBe("0102030405")
    }),
  )

  it(
    "anonymize renomme, libère le numéro, remplace le PIN, date, et oublie les ouvertures de l'app (ADR-0036)",
    inRollback(async () => {
      const record = await student({ contact: "0102030405", pin: "2468", app_opened_at: AT, android_opened_at: AT })
      expect(await repository.anonymize({ userId: record.id, firstName: "Compte", lastName: "supprimé", at: AT })).toBe(true)
      const anonymized = await row(record.id)
      expect(anonymized).toMatchObject({
        first_name: "Compte",
        last_name: "supprimé",
        contact: null,
        anonymized_at: AT,
        app_opened_at: null,
        android_opened_at: null,
      })
      expect(anonymized.pin_digest).toMatch(/^\$2a\$12\$/)
      expect(anonymized.pin_digest).not.toBe(record.pin_digest)
      expect(await signIn("0102030405", "2468")).toBeNull()
      expect((await student({ contact: "0102030405", pin: "2468" })).id).toBe(await signIn("0102030405", "2468"))
    }),
  )
})

describe("UserRepository : connexion", () => {
  it(
    "authenticate vérifie le PIN par bcrypt ; updatePin le remplace, au format de Rails",
    inRollback(async () => {
      const record = await student({ pin: "1357" })
      expect(await signIn(record.contact, "1357")).toBe(record.id)
      expect(await signIn(record.contact, "2468")).toBeNull()
      expect(await signIn(record.contact, "")).toBeNull()
      expect(await signIn("0199999999", "1357")).toBeNull()

      expect(await repository.updatePin({ userId: record.id, pin: "9753" })).toBe(true)
      expect((await row(record.id)).pin_digest).toMatch(/^\$2a\$12\$/)
      expect(await signIn(record.contact, "9753")).toBe(record.id)
      expect(await signIn(record.contact, "1357")).toBeNull()
    }),
  )

  it(
    "une direction archivée est refusée malgré le bon PIN et n'a plus d'établissement ; restaurée, elle retrouve tout (ADR-0077)",
    inRollback(async () => {
      const school = await create("schools")
      const admin = await schoolAdmin({ school, pin: "1357", archivedAt: AT })
      expect(await signIn(admin.contact, "1357")).toBeNull()
      expect(await actor(admin.id)).toEqual(new Actor({ userId: admin.id, role: "school_admin" }))
      await db().updateTable("school_staffs").set({ archived_at: null, archived_by_id: null }).where("user_id", "=", admin.id).execute()
      expect(await signIn(admin.contact, "1357")).toBe(admin.id)
      expect((await actor(admin.id))?.schoolId).toBe(school.id)
    }),
  )
})

describe("UserRepository : acteur", () => {
  it(
    "oldestActiveTeamActor : le premier créé par created_at, pas par id, sans les autres rôles ni les comptes anonymisés",
    inRollback(async () => {
      expect(await repository.oldestActiveTeamActor()).toBeNull()
      await person("team", { team_role: "field", created_at: after(-2 * DAY) })
      const oldest = await person("team", { team_role: "content", created_at: after(-10 * DAY) })
      await student({ created_at: after(-30 * DAY) })
      await person("team", { created_at: after(-20 * DAY), anonymized_at: after(-5 * DAY) })
      expect(await repository.oldestActiveTeamActor()).toEqual(new Actor({ userId: oldest.id, role: "team", teamRole: "content" }))
    }),
  )

  it(
    "un compte anonymisé n'agit plus, quel que soit son rôle ; un compte absent lève",
    inRollback(async () => {
      const admin = await person("team")
      expect((await actor(admin.id))?.role).toBe("team")
      await db().updateTable("users").set({ anonymized_at: AT }).where("id", "=", admin.id).execute()
      expect(await actor(admin.id)).toBeNull()
      await expect(actor(0)).rejects.toThrow()
    }),
  )

  it(
    "l'enseignant : l'établissement courant s'il y est rattaché, sinon le principal, sinon aucun (ADR-0094 §4.2)",
    inRollback(async () => {
      const [primary, other, left] = [await create("schools"), await create("schools"), await create("schools")]
      const user = await teacher({ school: primary })
      await addTeacherSchool(user, other)
      expect(await actor(user.id)).toEqual(new Actor({ userId: user.id, role: "teacher", schoolId: primary.id }))
      expect((await actor(user.id, other.id))?.schoolId).toBe(other.id)
      expect((await actor(user.id, primary.id))?.schoolId).toBe(primary.id)
      expect((await actor(user.id, left.id))?.schoolId).toBe(primary.id)
      const pending = await teacher({ school: null })
      expect((await actor(pending.id, left.id))?.schoolId).toBeNull()
    }),
  )

  it(
    "ED-05 : une direction porte son établissement et sa fonction, pas l'établissement de la session ; tout autre rôle n'a pas de fonction",
    inRollback(async () => {
      const school = await create("schools")
      const admin = await schoolAdmin({ school, pin: "1357", position: "educator" })
      const expected = new Actor({ userId: admin.id, role: "school_admin", schoolId: school.id, staffPosition: "educator" })
      expect(await signIn(admin.contact, "1357")).toBe(admin.id)
      expect(await actor(admin.id)).toEqual(expected)
      expect(await actor(admin.id, (await create("schools")).id)).toEqual(expected)
      for (const user of [await teacher({ school }), await student(), await person("team")])
        expect((await actor(user.id))?.staffPosition, user.role).toBeNull()
      expect((await actor((await person("school_admin")).id))?.schoolId).toBeNull()
    }),
  )

  it(
    "l'équipe porte son rôle, sans établissement",
    inRollback(async () => {
      const member = await person("team", { team_role: "content" })
      expect(await actor(member.id)).toEqual(new Actor({ userId: member.id, role: "team", teamRole: "content" }))
    }),
  )
})
