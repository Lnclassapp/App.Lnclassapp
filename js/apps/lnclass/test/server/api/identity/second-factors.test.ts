import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it, vi } from "vitest"
import secondFactors from "#server/api/identity/second-factors.routes.ts"
import { clientFor, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf, currentCode, digest, RATE_LIMITED, refused, unverifiedMember } from "./support.ts"

withDatabase()
testApp(secondFactors)
afterEach(() => void vi.useRealTimers())

const PATH = "/api/identity/second-factor"
const INCORRECT = { code: ["Code incorrect."] }
const BLANK = { code: ["doit être rempli(e)"] }
const devices = async () => (await db().selectFrom("known_device_accounts").select("user_id").execute()).map((account) => account.user_id)
const attempts = () => db().selectFrom("login_attempts").selectAll().where("kind", "=", "second_factor").execute()

it(
  "un compte de l'équipe non vérifié voit le formulaire, ou sa variante « code de secours »",
  inRollback(async () => {
    const { client } = await unverifiedMember()
    expect(await client.get(`${PATH}/new`)).toMatchObject({ status: 200, json: { backup: false } })
    expect((await client.get(`${PATH}/new?backup=1`)).json).toEqual({ backup: true })
    expect((await client.get(`${PATH}/new?backup=2`)).json).toEqual({ backup: false })
  }),
)

it(
  "le code du moment vérifie la session, retient l'appareil et ouvre l'accueil de l'équipe",
  inRollback(async () => {
    const { client, user, secret } = await unverifiedMember()
    refused(await client.post(PATH, { code: "000000" }), INCORRECT)
    expect(await devices()).toEqual([])
    expect(client.cookies.has("device_token")).toBe(false)
    expect(await client.post(PATH, { code: currentCode(secret) })).toMatchObject({
      status: 200,
      json: { redirect: "/teams", flash: { kind: "notice", message: "Vérification réussie" } },
    })
    const session = await db().selectFrom("sessions").selectAll().where("user_id", "=", user.id).executeTakeFirstOrThrow()
    expect(session.second_factor_verified_at).not.toBeNull()
    expect(await devices()).toEqual([user.id])
    expect(client.cookies.has("device_token")).toBe(true)
  }),
)

it(
  "un code faux est un essai journalisé, et ne revient pas ; un code vide se dit sous son champ",
  inRollback(async () => {
    const { client, user } = await unverifiedMember()
    const reply = await client.post(PATH, { code: "000000" })
    refused(reply, INCORRECT)
    expect(reply.text).not.toContain("000000")
    expect(await attempts()).toMatchObject([{ contact: user.contact, user_id: user.id, succeeded: false }])
    refused(await client.post(PATH, { code: "Zz9kP9wQ2m" }), INCORRECT)
    refused(await client.post(PATH, { code: "" }), BLANK)
    refused(await client.post(PATH, {}), BLANK)
    expect(await attempts()).toHaveLength(2)
  }),
)

it(
  "un code envoyé comme liste ou objet est mal écrit, même s'il est juste, sans essai journalisé",
  inRollback(async () => {
    const { client, secret } = await unverifiedMember()
    for (const code of [[currentCode(secret)], [], { a: currentCode(secret) }]) refused(await client.post(PATH, { code }), INCORRECT)
    refused(await client.post(PATH, { code: null }), BLANK)
    expect(await attempts()).toEqual([])
  }),
)

it(
  "un code déjà servi est refusé",
  inRollback(async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    const { client, user, secret } = await unverifiedMember()
    expect((await client.post(PATH, { code: currentCode(secret) })).status).toBe(200)
    refused(await (await clientFor(user, { isVerified: false })).post(PATH, { code: currentCode(secret) }), INCORRECT)
  }),
)

it(
  "un code de secours sert une fois, espaces compris",
  inRollback(async () => {
    const { client, user } = await unverifiedMember()
    await create("backup_codes", { user_id: user.id, code_digest: digest("Hx3kP9wQ2m") })
    expect((await client.post(PATH, { backup: "1", code: "Hx3k P9wQ 2m" })).json).toMatchObject({ redirect: "/teams" })
    expect(await auditsOf("backup_code.used")).toHaveLength(1)
    refused(await (await clientFor(user, { isVerified: false })).post(PATH, { code: "Hx3kP9wQ2m" }), INCORRECT)
  }),
)

it(
  "cinq échecs verrouillent le second facteur, même avec le bon code",
  inRollback(async () => {
    const { client, user, secret } = await unverifiedMember()
    for (let index = 0; index < 5; index++)
      await create("login_attempts", { contact: String(user.contact), kind: "second_factor", succeeded: false, created_at: new Date() })
    // Un compte verrouillé ne s'ouvre plus que par la récupération assistée, sans heure de fin.
    const locked = "Trop de tentatives. Demandez un code de récupération à votre enseignant ou à l'équipe."
    refused(await client.post(PATH, { code: currentCode(secret) }), { base: [locked] }, 429)
  }),
)

it(
  "le sixième essai d'une minute : 429 dans le formulaire",
  inRollback(async () => {
    const { client } = await unverifiedMember()
    for (let sent = 0; sent < 5; sent++) await client.post(PATH, { code: "000000" })
    refused(await client.post(PATH, { code: "000000" }), { base: [RATE_LIMITED] }, 429)
  }),
)

it(
  "déjà vérifié : l'accueil ; sans second facteur : l'activation ; un visiteur : la connexion",
  inRollback(async () => {
    const verified = await signInAs("team")
    const { client: fresh } = await unverifiedMember({ enrolled: false })
    // Six envois : le renvoi passe avant la limite de débit, comme en Rails.
    for (let sent = 0; sent < 6; sent++) expect((await verified.post(PATH, { code: "123456" })).json).toEqual({ redirect: "/teams" })
    expect((await verified.get(`${PATH}/new`)).json).toEqual({ redirect: "/teams" })
    expect((await (await signInAs("student")).get(`${PATH}/new`)).json).toEqual({ redirect: "/students" })
    expect((await fresh.get(`${PATH}/new`)).json).toEqual({ redirect: "/identity/second-factor/enrollment/new" })
    expect((await fresh.post(PATH, { code: "123456" })).json).toEqual({ redirect: "/identity/second-factor/enrollment/new" })
    expect(await visitor().get(`${PATH}/new`)).toMatchObject({ status: 401, json: { redirect: "/login" } })
  }),
)
