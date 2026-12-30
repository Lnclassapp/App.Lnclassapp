import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import profileNames from "#server/api/identity/profile-names.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"

withDatabase()
beforeAll(() => void testApp(profileNames))

const nameOf = (id: number) => db().selectFrom("users").select(["first_name", "last_name"]).where("id", "=", id).executeTakeFirstOrThrow()
const audits = () => db().selectFrom("audit_events").selectAll().where("action", "=", "profile.name_changed").execute()

it(
  "tout compte connecté ouvre et corrige son nom, un visiteur non",
  inRollback(async () => {
    const rights = { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 }
    await expectRights("GET /api/profile/name/edit", rights)
    await expectRights("PATCH /api/profile/name", rights, { body: { last_name: "Koné", first_name: "Aya" } })
    await expectRights("PUT /api/profile/name", { visitor: 401, student: 200 }, { body: { last_name: "Koné", first_name: "Aya" } })
  }),
)

it(
  "la fenêtre est remplie avec le nom actuel",
  inRollback(async () => {
    const student = await signInAs("student", { first_name: "Aya", last_name: "Koné" })
    expect((await student.get("/api/profile/name/edit")).json).toEqual({ values: { last_name: "Koné", first_name: "Aya" } })
  }),
)

it(
  "un nom valide est nettoyé, écrit et tracé ; l'élève est tutoyé",
  inRollback(async () => {
    const student = await signInAs("student", { first_name: "Aya", last_name: "Koné" })
    const { status, json } = await student.patch("/api/profile/name", { first_name: "  Aya   Marie ", last_name: "Koné" })
    expect([status, json]).toEqual([200, { flash: { kind: "notice", message: "Ton nom est enregistré." } }])
    expect(await nameOf(student.user.id)).toEqual({ first_name: "Aya Marie", last_name: "Koné" })
    expect(await audits()).toMatchObject([
      {
        actor_id: student.user.id,
        subject_type: "User",
        subject_id: student.user.id,
        metadata: { previous: { first_name: "Aya", last_name: "Koné" }, current: { first_name: "Aya Marie", last_name: "Koné" } },
      },
    ])
  }),
)

it(
  "un enseignant est vouvoyé",
  inRollback(async () => {
    const teacher = await signInAs("teacher")
    const { json } = await teacher.patch("/api/profile/name", { first_name: "Yao Paul", last_name: "Kouassi" })
    expect(json).toEqual({ flash: { kind: "notice", message: "Votre nom est enregistré." } })
  }),
)

it(
  "un nom vide, blanc ou trop long est refusé sous son champ, et rien n'est écrit",
  inRollback(async () => {
    const student = await signInAs("student", { first_name: "Aya", last_name: "Koné" })
    const cases: [object, object][] = [
      [{ last_name: "" }, { last_name: ["Le nom est obligatoire."] }],
      [{ first_name: "   " }, { first_name: ["Le ou les prénoms sont obligatoires."] }],
      [{ last_name: "a".repeat(51) }, { last_name: ["Le nom compte 50 caractères au plus."] }],
      [{ first_name: "b".repeat(81) }, { first_name: ["Les prénoms comptent 80 caractères au plus."] }],
    ]
    for (const [entry, errors] of cases) {
      const { status, json } = await student.patch("/api/profile/name", { first_name: "Aya Marie", last_name: "Koné", ...entry })
      expect([status, json]).toEqual([422, { errors }])
    }
    // Une liste à la place d'un texte : le champ manque, comme avec params.expect.
    const list = await student.patch("/api/profile/name", { first_name: "Aya Marie", last_name: ["Koné"] })
    expect([list.status, list.json]).toEqual([422, { errors: { last_name: ["Le nom est obligatoire."] } }])
    expect((await student.patch("/api/profile/name", { last_name: ["Koné"] })).status).toBe(400)
    expect((await student.patch("/api/profile/name", {})).status).toBe(400)
    expect((await nameOf(student.user.id)).first_name).toBe("Aya")
    expect(await audits()).toEqual([])
  }),
)
