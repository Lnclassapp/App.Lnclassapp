import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"
import { AT, after, DAY, HOUR, MINUTE, student, type UserRow, withDatabase } from "./support.ts"

const repository = new KnownDeviceRepository()
const digest = (letter: string) => letter.repeat(64)
const remember = (user: { id: number }, { at = AT, on = "a", previous }: { at?: Date; on?: string; previous?: string } = {}) =>
  repository.remember({ tokenDigest: digest(on), userId: user.id, at, previousDigest: previous === undefined ? null : digest(previous) })
const find = (on = "a", at = AT) => repository.findByTokenDigest({ tokenDigest: digest(on), at })
const userIds = async (on = "a") => (await find(on))?.accounts.map((account) => account.userId)
const publicId = async (on = "a") => (await find(on))?.primary?.publicId ?? ""
const devices = () => db().selectFrom("known_devices").selectAll().execute()
const accounts = () => db().selectFrom("known_device_accounts").selectAll().execute()
const students = async (size: number) => {
  const users: UserRow[] = []
  while (users.length < size) users.push(await student())
  return users
}

withDatabase()

it(
  "l'empreinte précédente renouvelle le même appareil, garde ses comptes et tue l'ancienne",
  inRollback(async () => {
    await remember(await student())
    const [device] = await devices()
    await remember(await student(), { on: "b", previous: "a" })
    expect((await devices()).map((row) => row.id)).toEqual([device?.id])
    expect(await find("a")).toBeNull()
    expect((await find("b"))?.accounts).toHaveLength(2)
  }),
)

it(
  "une empreinte précédente inconnue crée l'appareil sous la nouvelle",
  inRollback(async () => {
    await remember(await student(), { on: "c", previous: "d" })
    expect((await find("c"))?.accounts).toHaveLength(1)
  }),
)

it(
  "une empreinte inconnue ne trouve rien, ne donne aucun numéro et n'oublie rien",
  inRollback(async () => {
    expect(await find()).toBeNull()
    await remember(await student())
    expect(await repository.contactFor({ tokenDigest: digest("e"), publicId: await publicId(), at: AT })).toBeNull()
    expect(await repository.forget({ tokenDigest: digest("e"), publicId: await publicId() })).toBe(0)
    expect(await accounts()).toHaveLength(1)
  }),
)

it(
  "un compte retenu montre son prénom et son numéro masqué, jamais le numéro entier",
  inRollback(async () => {
    const user = await student({ first_name: "Awa", contact: "0584285885" })
    await remember(user)
    const account = (await find())?.primary
    expect(account).toMatchObject({ firstName: "Awa", maskedContact: "05 84 2• •• 85", userId: user.id })
    expect(account?.publicId).toHaveLength(14)
    expect(JSON.stringify(account)).not.toContain("0584285885")
  }),
)

it(
  "l'appareil ne garde que l'empreinte ; retenir encore garde une ligne par compte",
  inRollback(async () => {
    const user = await student()
    await remember(user)
    await remember(user, { at: after(MINUTE) })
    expect((await devices()).map((row) => row.token_digest)).toEqual([digest("a")])
    expect((await accounts()).map((row) => row.last_used_at)).toEqual([after(MINUTE)])
  }),
)

it(
  "les comptes viennent du plus récent au plus ancien",
  inRollback(async () => {
    const [old, recent] = [await student(), await student()]
    await remember(old, { at: after(-2 * DAY) })
    await remember(recent, { at: after(-DAY) })
    expect(await userIds()).toEqual([recent.id, old.id])
  }),
)

it(
  "un quatrième compte évince le moins récemment utilisé",
  inRollback(async () => {
    const users = await students(4)
    for (const [index, user] of users.entries()) await remember(user, { at: after((index - 10) * HOUR) })
    expect(await userIds()).toEqual(
      users
        .slice(-3)
        .map((user) => user.id)
        .reverse(),
    )
    expect(await accounts()).toHaveLength(3)
  }),
)

it(
  "réutiliser un compte le sauve de la prochaine éviction",
  inRollback(async () => {
    const users = await students(3)
    for (const [index, user] of users.entries()) await remember(user, { at: after((index - 10) * HOUR) })
    const [first, second] = users.map((user) => user.id)
    await remember({ id: first ?? 0 }, { at: after(-HOUR) })
    await remember(await student())
    expect(await userIds()).toContain(first)
    expect(await userIds()).not.toContain(second)
  }),
)

it(
  "une entrée inutilisée depuis plus de 90 jours est ignorée ; 90 jours pile, non",
  inRollback(async () => {
    const [stale, fresh] = [await student(), await student()]
    await remember(stale, { at: after(-90 * DAY - 1) })
    expect(await find()).toBeNull()
    await remember(fresh, { at: after(-90 * DAY) })
    expect(await userIds()).toEqual([fresh.id])
  }),
)

it(
  "un compte anonymisé est ignoré",
  inRollback(async () => {
    const user = await student()
    await remember(user)
    await db().updateTable("users").set({ anonymized_at: AT, contact: null }).where("id", "=", user.id).execute()
    expect(await find()).toBeNull()
  }),
)

it(
  "deux appareils gardent chacun leurs comptes ; contactFor ne donne que ceux de l'appareil",
  inRollback(async () => {
    const [mine, yours] = [await student({ contact: "0584285885" }), await student()]
    await remember(mine)
    await remember(yours, { on: "b" })
    expect(await userIds("a")).toEqual([mine.id])
    expect(await userIds("b")).toEqual([yours.id])
    const account = { publicId: await publicId() }
    expect(await repository.contactFor({ tokenDigest: digest("a"), ...account, at: AT })).toBe("0584285885")
    expect(await repository.contactFor({ tokenDigest: digest("b"), ...account, at: AT })).toBeNull()
    expect(await repository.contactFor({ tokenDigest: digest("a"), ...account, at: after(91 * DAY) })).toBeNull()
  }),
)

it(
  "forget retire un compte et dit combien il en reste ; le dernier emporte l'appareil",
  inRollback(async () => {
    const [first, second] = [await student(), await student()]
    await remember(first, { at: after(-HOUR) })
    await remember(second)
    expect(await repository.forget({ tokenDigest: digest("a"), publicId: await publicId() })).toBe(1)
    expect(await userIds()).toEqual([first.id])
    expect(await repository.forget({ tokenDigest: digest("a"), publicId: await publicId() })).toBe(0)
    expect(await devices()).toEqual([])
  }),
)

it(
  "oublier le compte d'un autre appareil ne retire rien",
  inRollback(async () => {
    await remember(await student())
    await remember(await student(), { on: "b" })
    expect(await repository.forget({ tokenDigest: digest("a"), publicId: await publicId("b") })).toBe(1)
    expect(await accounts()).toHaveLength(2)
  }),
)

it(
  "revokeAllFor retire le compte de tous les appareils",
  inRollback(async () => {
    const [user, other] = [await student(), await student()]
    await remember(user)
    await remember(user, { on: "b" })
    await remember(other)
    expect(await repository.revokeAllFor({ userId: user.id })).toBe(2)
    expect(await userIds()).toEqual([other.id])
    expect(await find("b")).toBeNull()
    expect(await devices()).toHaveLength(1)
  }),
)

it(
  "purgeExpired retire les vieilles entrées et les appareils laissés vides",
  inRollback(async () => {
    await remember(await student(), { at: after(-91 * DAY) })
    await remember(await student(), { on: "b" })
    expect(await repository.purgeExpired({ at: AT })).toBe(1)
    expect((await devices()).map((row) => row.token_digest)).toEqual([digest("b")])
  }),
)

it(
  "supprimer le compte retire ses entrées par la clé étrangère",
  inRollback(async () => {
    const user = await student()
    await remember(user)
    await db().deleteFrom("users").where("id", "=", user.id).execute()
    expect(await accounts()).toEqual([])
  }),
)
