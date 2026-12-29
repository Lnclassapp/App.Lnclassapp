import { inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { account, ENTRY_ROUTES, SIGNED_IN, type SignInReply } from "./sign-in-support.ts"

withDatabase()
beforeAll(() => void testApp(ENTRY_ROUTES))

const EMPTY = { stage: "contact", contact: null, known: null, wrongApp: null, errors: {} }
const page = (client: Client, search = "") => client.get<SignInReply>(`/api/teacher${search}`)
const send = (client: Client, body: object) => client.post<SignInReply>("/api/teacher", body)

it(
  "/teacher : le numéro, puis le code ; le bon code connecte l'enseignant",
  inRollback(async () => {
    const { contact } = await account("teacher")
    const client = visitor()
    expect((await page(client)).json).toEqual(EMPTY)
    expect((await send(client, { contact })).json).toEqual({ redirect: "/teacher" })
    expect((await page(client)).json).toEqual({ ...EMPTY, stage: "pin", contact })
    expect((await send(client, { pin: "2468" })).json).toEqual({ redirect: "/teachers", flash: SIGNED_IN })
    expect((await page(client)).json).toEqual({ redirect: "/teachers" })
  }),
)

it(
  "un code faux reste sur l'écran du code ; ?fresh=1 oublie le numéro et le remet dans le champ",
  inRollback(async () => {
    const { contact } = await account("teacher")
    const client = visitor()
    await send(client, { contact })
    const { status, json } = await send(client, { pin: "1357" })
    expect([status, json]).toEqual([422, { ...EMPTY, stage: "pin", contact, errors: { pin: ["Code secret incorrect."] } }])
    expect((await page(client, "?fresh=1")).json).toEqual({ ...EMPTY, contact })
    expect((await page(client)).json).toEqual(EMPTY)
  }),
)

it(
  "un numéro sans compte ouvre l'inscription des enseignants, le numéro gardé",
  inRollback(async () => {
    const client = visitor()
    expect((await send(client, { contact: "0501020304" })).json).toEqual({ redirect: "/teacher-signup?confirmed=1" })
    expect((await page(client)).json).toEqual({ ...EMPTY, stage: "new_account", contact: "0501020304" })
  }),
)

it(
  "un code sans numéro gardé ramène à /teacher ; une personne connectée retrouve son accueil",
  inRollback(async () => {
    expect((await send(visitor(), { pin: "2468" })).json.redirect).toBe("/teacher")
    expect((await page(await signInAs("student"))).json).toEqual({ redirect: "/students" })
  }),
)
