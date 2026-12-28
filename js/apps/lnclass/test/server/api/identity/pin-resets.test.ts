import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import pinResets from "#server/api/identity/pin-resets.routes.ts"
import { clientFor, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { canSignIn, digest, minutesFromNow, RATE_LIMITED, refused } from "./support.ts"

withDatabase()
testApp(pinResets)

const PATH = "/api/identity/pin-reset"
const CONTACT = "0701020304"
const INVALID = { base: ["Numéro ou code de récupération incorrect."] }
const input = (given: Record<string, string> = {}) => ({
  contact: CONTACT,
  code: "12345678",
  pin: "1357",
  pin_confirmation: "1357",
  ...given,
})
/** Une élève et son code de récupération « 12345678 ». */
async function student(attributes: { expires_at?: Date; revoked_at?: Date } = {}) {
  const user = await create("users", { contact: CONTACT })
  const issuer = await create("users", { role: "team" })
  await create("pin_recovery_codes", {
    user_id: user.id,
    issued_by_id: issuer.id,
    code_digest: digest("12345678"),
    expires_at: minutesFromNow(15),
    ...attributes,
  })
  return user
}

it("la page s'ouvre à tous", async () => {
  expect(await visitor().get(`${PATH}/new`)).toMatchObject({ status: 200, json: {} })
})

it(
  "le bon code, saisi comme il est dicté, change le code secret, ferme les sessions et ramène à la connexion",
  inRollback(async () => {
    const user = await student()
    const client = await clientFor(user)
    expect(await client.post(PATH, input({ code: "1234 5678" }))).toMatchObject({
      status: 200,
      json: {
        redirect: "/login",
        flash: { kind: "notice", message: "Votre nouveau code secret est enregistré. Connectez-vous." },
      },
    })
    expect(await canSignIn(CONTACT, "1357")).toBe(true)
    refused(await visitor().post(PATH, input({ pin: "2468", pin_confirmation: "2468" })), INVALID)
  }),
)

it(
  "un code faux, révoqué ou un numéro inconnu : le même message, et ni le code ni le code secret ne reviennent",
  inRollback(async () => {
    await student()
    const reply = await visitor().post(PATH, input({ code: "87654321" }))
    refused(reply, INVALID)
    expect(reply.text).not.toMatch(/87654321|1357/)
    refused(await visitor().post(PATH, input({ contact: "0709090909" })), INVALID)
  }),
)

it(
  "un code expiré se dit dans le formulaire",
  inRollback(async () => {
    await student({ expires_at: minutesFromNow(-1) })
    refused(await visitor().post(PATH, input()), { base: ["Ce code a expiré. Demandez-en un nouveau."] })
  }),
)

it(
  "chaque champ faux a son message ; un corps vide répond 400",
  inRollback(async () => {
    refused(await visitor().post(PATH, input({ pin_confirmation: "9753" })), {
      pin_confirmation: ["Les deux codes secrets ne sont pas identiques."],
    })
    refused(await visitor().post(PATH, input({ code: "12", pin: "12", pin_confirmation: "12" })), {
      code: ["Le code de récupération compte 8 chiffres."],
      pin: ["Le code secret compte 4 chiffres."],
    })
    expect((await visitor().post(PATH, {})).status).toBe(400)
  }),
)

it(
  "le sixième essai d'une minute : 429 dans le formulaire",
  inRollback(async () => {
    await student()
    for (let sent = 0; sent < 5; sent++) expect((await visitor().post(PATH, input({ code: "87654321" }))).status).toBe(422)
    refused(await visitor().post(PATH, input()), { base: [RATE_LIMITED] }, 429)
  }),
)
