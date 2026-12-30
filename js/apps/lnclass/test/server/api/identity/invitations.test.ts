import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import invitations from "#server/api/identity/invitations.routes.ts"
import { captureLogs } from "#server/http/log.ts"
import { testApp, visitor, withDatabase } from "../../../support/index.ts"
import { auditsOf, canSignIn, invite, minutesFromNow, RATE_LIMITED, railsSession, refused, userWith } from "./support.ts"

withDatabase()
testApp(invitations)

const TOKEN = "a".repeat(32)
const PATH = `/api/invitations/${TOKEN}`
const input = (given: Record<string, string> = {}) => ({
  last_name: "Kouassi",
  first_name: "Aya Marie",
  gender: "female",
  pin: "4821",
  pin_confirmation: "4821",
  ...given,
})
const TAKEN = "Ce numéro a déjà un compte Lnclass. Connectez-vous, ou demandez une nouvelle invitation pour un autre numéro."
const reload = (id: number) => db().selectFrom("invitations").selectAll().where("id", "=", id).executeTakeFirstOrThrow()

it(
  "le lien montre le formulaire, jamais le numéro ; une direction lit le nom de son établissement",
  inRollback(async () => {
    await invite(TOKEN)
    expect(await visitor().get(PATH)).toMatchObject({ status: 200, json: { schoolName: null }, text: '{"schoolName":null}' })

    const school = await create("schools", { name: "Lycée Moderne" })
    await invite("b".repeat(32), { kind: "school_staff", team_role: null, contact: "0500000007", school_id: school.id, position: "deputy" })
    expect((await visitor().get(`/api/invitations/${"b".repeat(32)}`)).json).toEqual({ schoolName: "Lycée Moderne" })
  }),
)

it(
  "accepter crée le compte équipe, use le lien et mène à la connexion ; aucune session, le numéro attend dans le cookie chiffré",
  inRollback(async () => {
    const invitation = await invite(TOKEN)
    const client = visitor()
    const reply = await client.post(PATH, input())
    expect(reply).toMatchObject({
      status: 200,
      json: {
        redirect: "/login",
        flash: { kind: "notice", message: "Votre compte est créé. Connectez-vous : la vérification en deux étapes vous sera demandée." },
      },
    })
    expect(reply.text).not.toMatch(/0100000009|01 00/)
    expect(railsSession(client, "login_contact")).toBe("0100000009")
    expect(client.cookies.has("session_token")).toBe(false)
    expect(await db().selectFrom("sessions").select("id").execute()).toEqual([])
    const user = await userWith("0100000009")
    expect(user).toMatchObject({ role: "team", team_role: "content", last_name: "Kouassi", first_name: "Aya Marie", gender: "female" })
    expect(await canSignIn("0100000009", "4821")).toBe(true)
    expect(await db().selectFrom("totp_credentials").select("id").execute()).toEqual([])
    expect((await reload(invitation.id)).accepted_user_id).toBe(user?.id)
    expect((await auditsOf("invitation.accepted")).map((audit) => audit.actor_id)).toEqual([user?.id])
  }),
)

it(
  "FU-32, ID-08 : une invitation de direction mène à la même connexion et marque « invitation »",
  inRollback(async () => {
    const school = await create("schools")
    await invite(TOKEN, { kind: "school_staff", team_role: null, contact: "0500000007", school_id: school.id, position: "deputy" })
    const client = visitor()
    expect((await client.post(PATH, input())).json).toEqual({
      redirect: "/login",
      flash: { kind: "notice", message: "Votre compte est créé. Connectez-vous avec votre numéro et votre code secret." },
    })
    expect(railsSession(client, "login_contact")).toBe("0500000007")
    const staff = await db().selectFrom("school_staffs").select(["joined_via", "position"]).execute()
    expect(staff).toEqual([{ joined_via: "invitation", position: "deputy" }])
  }),
)

it(
  "ED-12 : un chef arrivé entre-temps fait refuser l'invitation de chef, rien n'est créé, le lien reste ouvert",
  inRollback(async () => {
    const school = await create("schools")
    await create("school_staffs", { user_id: (await create("users", { role: "school_admin" })).id, school_id: school.id, position: "head" })
    const invitation = await invite(TOKEN, {
      kind: "school_staff",
      team_role: null,
      contact: "0500000011",
      school_id: school.id,
      position: "head",
    })
    const client = visitor()
    refused(await client.post(PATH, input()), {
      base: ["Votre établissement a déjà un chef d'établissement sur Lnclass. Demandez à l'équipe Lnclass une nouvelle invitation."],
    })
    expect(await userWith("0500000011")).toBeUndefined()
    expect((await reload(invitation.id)).accepted_at).toBeNull()
    expect(railsSession(client, "login_contact")).toBeNull()
  }),
)

it(
  "FU-33 : une saisie fausse se dit sous chaque champ, ne rend pas le code et ne garde rien pour la connexion",
  inRollback(async () => {
    const invitation = await invite(TOKEN)
    const client = visitor()
    const reply = await client.post(PATH, input({ first_name: "", gender: "", pin_confirmation: "1357" }))
    refused(reply, {
      first_name: ["Saisissez votre ou vos prénoms."],
      gender: ["Choisissez votre genre."],
      pin_confirmation: ["Les deux codes secrets ne sont pas identiques."],
    })
    expect(reply.text).not.toMatch(/4821|1357/)
    refused(await client.post(PATH, input({ last_name: "" })), { last_name: ["Saisissez votre nom."] })
    expect((await client.post(PATH, {})).status).toBe(422)
    expect(railsSession(client, "login_contact")).toBeNull()
    expect((await reload(invitation.id)).accepted_at).toBeNull()
  }),
)

it(
  "un numéro devenu un compte entre-temps se dit en tête du formulaire, sans rien garder",
  inRollback(async () => {
    const invitation = await invite(TOKEN)
    await create("users", { role: "teacher", contact: "0100000009" })
    const client = visitor()
    refused(await client.post(PATH, input()), { base: [TAKEN] })
    expect(railsSession(client, "login_contact")).toBeNull()
    expect((await reload(invitation.id)).accepted_at).toBeNull()
  }),
)

it(
  "un lien déjà servi, expiré ou révoqué : 410 à la lecture, 422 à l'envoi, même avec une saisie fausse",
  inRollback(async () => {
    const [used, expired, revoked] = ["c", "d", "e"].map((letter) => letter.repeat(32)) as [string, string, string]
    await invite(used)
    await invite(expired, { contact: "0100000010", expires_at: minutesFromNow(-1) })
    await invite(revoked, { contact: "0100000011", revoked_at: minutesFromNow(-60) })
    expect((await visitor().post(`/api/invitations/${used}`, input())).status).toBe(200)
    for (const [index, token] of [used, expired, revoked].entries()) {
      const from = { headers: { "X-Forwarded-For": `41.0.0.${index + 1}` } }
      const path = `/api/invitations/${token}`
      expect(await visitor().get(path, from)).toMatchObject({ status: 410, json: { expired: true } })
      for (const body of [input({ pin: "1357", pin_confirmation: "1357" }), {}])
        expect(await visitor().post(path, body, from)).toMatchObject({ status: 422, text: '{"expired":true,"errors":{}}' })
    }
    expect(await db().selectFrom("users").select("contact").execute()).toEqual([{ contact: "0100000009" }])
  }),
)

it(
  "un jeton inconnu : 404",
  inRollback(async () => {
    expect((await visitor().get(PATH)).status).toBe(404)
    expect((await visitor().post(PATH, input())).status).toBe(404)
  }),
)

it(
  "la sixième demande d'une minute, lecture comprise : 429 dans le formulaire",
  inRollback(async () => {
    const school = await create("schools", { name: "Lycée Moderne" })
    await invite(TOKEN, { kind: "school_staff", team_role: null, school_id: school.id, position: "deputy" })
    await visitor().get(PATH)
    for (let sent = 0; sent < 4; sent++) expect((await visitor().post(PATH, input({ pin_confirmation: "1357" }))).status).toBe(422)
    refused(await visitor().post(PATH, input()), { base: [RATE_LIMITED] }, 429)
    expect(await userWith("0100000009")).toBeUndefined()
    expect(await visitor().get(PATH)).toMatchObject({
      status: 429,
      json: { schoolName: "Lycée Moderne", errors: { base: [RATE_LIMITED] } },
    })
    // Un lien inconnu n'en dit pas plus.
    const unknown = await visitor().get(`/api/invitations/${"1".repeat(32)}`)
    expect(unknown).toMatchObject({ status: 429, json: { schoolName: null, errors: { base: [RATE_LIMITED] } } })
  }),
)

it(
  "le jeton n'entre dans aucun journal",
  inRollback(async () => {
    await invite(TOKEN)
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    try {
      await visitor().get(PATH)
      await visitor().post(PATH, input())
    } finally {
      captureLogs(null)
    }
    expect(lines.join("\n")).not.toMatch(new RegExp(`${TOKEN}|0100000009|4821`))
  }),
)
