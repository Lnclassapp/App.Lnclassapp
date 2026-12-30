import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it } from "vitest"
import type { HelpRequestInput } from "#contracts/analytics/help-requests.ts"
import helpRequests from "#server/api/analytics/help-requests.routes.ts"
import { configure } from "#server/config.ts"
import { config, events, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
testApp(helpRequests)
afterEach(() => configure(null))

const PATH = "/api/analytics/help-requests"
const HOME: HelpRequestInput = { screen: "student_home" }
const OTHER: HelpRequestInput = { screen: "other" }
const messageOf = (href: string) => new URL(href).searchParams.get("text")

it(
  "droits : tout rôle connecté",
  inRollback(() =>
    expectRights(`POST ${PATH}`, { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 }, { body: OTHER }),
  ),
)

it(
  "écrit help_requested pour chaque demande, puis mène au WhatsApp du support avec le message prêt",
  inRollback(async () => {
    const student = await signInAs("student", { first_name: "Awa", last_name: "Koné" })
    const school = await create("schools", { name: "Collège Test" })
    const classroom = await create("classrooms", { school_id: school.id, name: "6ème A" })
    await create("classroom_students", { classroom_id: classroom.id, student_id: student.user.id, primary: true })
    const team = await signInAs("team")

    const replies = [await student.post<{ redirect: string }>(PATH, HOME), await team.post<{ redirect: string }>(PATH, HOME)]
    for (const { json } of replies) expect(json.redirect).toMatch(`https://wa.me/${config().support.whatsapp}?text=`)
    const [asked, plain] = replies.map(({ json }) => messageOf(json.redirect))
    expect(asked).toContain("Awa")
    expect(asked).toContain("6ème A")
    expect(asked).toContain("Collège Test")
    expect(asked).not.toContain("Koné")
    expect(plain).not.toContain(team.user.first_name)

    expect(
      (await events("help_requested")).map(({ user_id, role, dedup_key, properties }) => [user_id, role, dedup_key, properties]),
    ).toEqual([
      [student.user.id, "student", null, HOME],
      [team.user.id, "team", null, HOME],
    ])
  }),
)

it(
  "sans numéro WhatsApp réglé, la demande s'écrit puis mène à la page d'aide",
  inRollback(async () => {
    const student = await signInAs("student")
    configure({ ...config(), support: { ...config().support, whatsapp: "" } })
    expect((await student.post(PATH, OTHER)).json).toEqual({ redirect: "/aide" })
    expect(await events("help_requested")).toHaveLength(1)
  }),
)

it(
  "un écran libre, forgé ou absent est refusé sans rien écrire ; une destination envoyée est ignorée",
  inRollback(async () => {
    const student = await signInAs("student")
    for (const body of [{ screen: "Jean 0700000000" }, { screen: ["other"] }, {}])
      expect(await student.post(PATH, body)).toMatchObject({ status: 422, text: "" })
    expect(await events("help_requested")).toEqual([])
    const evil = "https://evil.example/"
    expect((await student.post(PATH, { ...OTHER, url: evil, destination: evil })).text).not.toContain("evil.example")
  }),
)

it(
  "au-delà de 20 demandes par minute, 429 et rien n'est écrit",
  inRollback(async () => {
    const student = await signInAs("student")
    for (let call = 1; call <= 20; call += 1) expect((await student.post(PATH, OTHER)).status).toBe(200)
    expect((await student.post(PATH, OTHER)).status).toBe(429)
    expect(await events("help_requested")).toHaveLength(20)
  }),
)
