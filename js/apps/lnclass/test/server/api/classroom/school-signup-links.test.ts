import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { MINUTE, travel } from "../identity/sign-in-support.ts"
import { enterAsNew, SIGNUP, SIGNUP_ROUTES, type SignupReply, signupSetup } from "./signup-support.ts"

withDatabase()
testApp(SIGNUP_ROUTES)

const scan = (publicId: string, client: Client) => client.get<{ redirect?: string }>(`/api/ecole/${publicId}`)
const chosenBy = async (client: Client, search = "") =>
  (await client.get<SignupReply>(`${SIGNUP}${search}`)).json.picker?.search.chosen?.publicId ?? null

it(
  "CA-9 : l'établissement actif est gardé ; l'inscription s'ouvre ensuite avec lui",
  inRollback(async () => {
    const { school } = await signupSetup()
    const client = visitor()
    expect((await scan(school.public_id, client)).json).toEqual({ redirect: "/student" })
    expect(await chosenBy(client), "avant l'entrée, rien n'est choisi d'avance").toBeNull()
    await enterAsNew(client)
    expect(await chosenBy(client)).toBe(school.public_id)

    const other = await create("schools")
    expect(await chosenBy(client, `?student_registration[school_public_id]=${other.public_id}`)).toBe(other.public_id)
  }),
)

it(
  "CA-9 : l'établissement gardé s'oublie après 30 minutes",
  inRollback(async () => {
    const { school } = await signupSetup()
    const client = visitor()
    await scan(school.public_id, client)
    travel(31 * MINUTE)
    await enterAsNew(client)
    expect(await chosenBy(client)).toBeNull()
  }),
)

it(
  "CA-9 : inconnu, inactif ou en brouillon : la même redirection, rien gardé",
  inRollback(async () => {
    const [inactive, draft] = [await create("schools", { status: "inactive" }), await create("schools", { status: "draft" })]
    for (const publicId of ["Zzzzzzzzzzzzzz", inactive.public_id, draft.public_id]) {
      const client = visitor()
      expect((await scan(publicId, client)).json, publicId).toEqual({ redirect: "/student" })
      expect(await chosenBy(await enterAsNew(client)), publicId).toBeNull()
    }
  }),
)

it(
  "CA-9 : un élève connecté va à son accueil",
  inRollback(async () => {
    const { school } = await signupSetup()
    expect((await scan(school.public_id, await signInAs("student"))).json.redirect).toMatch(/^\/students/)
  }),
)

it(
  "un identifiant mal formé n'est pas une adresse : 404",
  inRollback(async () => {
    for (const publicId of ["inconnu", "x".repeat(300), "ecopalmiers111"])
      expect((await scan(publicId, visitor())).status, publicId).toBe(404)
  }),
)

it(
  "CA-9 : la 61e ouverture d'une minute reçoit 429 et ne dit rien",
  inRollback(async () => {
    const { school } = await signupSetup()
    for (let index = 0; index < 60; index++) expect((await scan("Zzzzzzzzzzzzzz", visitor())).status).toBe(200)
    const { status, text } = await scan(school.public_id, visitor())
    expect(status).toBe(429)
    expect(text).not.toContain(school.name)
  }),
)
