import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { hashSync } from "@node-rs/bcrypt"
import { beforeAll, expect, it } from "vitest"
import { t } from "#i18n/server.ts"
import profilePins from "#server/api/identity/profile-pins.routes.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { type Client, clientFor, expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"

const PINS = ["2468", "1357", "9753", "1358"]
const pin_digest = hashSync("2468", { cost: 4 })
withDatabase()
beforeAll(() => void testApp(profilePins))

const change = (client: Client, entry: object = {}) =>
  client.patch("/api/profile/pin", { current_pin: "2468", pin: "1357", pin_confirmation: "1357", ...entry })
const opensWith = async ({ user }: SignedInClient, pin: string) =>
  (await new UserRepository().authenticate({ contact: user.contact ?? "", pin })) !== null
const sessionIds = async ({ user }: SignedInClient) =>
  (await db().selectFrom("sessions").select("id").where("user_id", "=", user.id).orderBy("id").execute()).map(({ id }) => id)
const audits = (action = "pin.changed") => db().selectFrom("audit_events").selectAll().where("action", "=", action).execute()
const expectPinKept = async (client: SignedInClient) => {
  expect(await opensWith(client, "2468")).toBe(true)
  expect(await audits()).toEqual([])
}
const expectNoPin = (text: string) => {
  for (const pin of PINS) expect(text).not.toContain(pin)
}

it(
  "tout compte connecté ouvre la fenêtre, un visiteur non",
  inRollback(async () => {
    await expectRights("GET /api/profile/pin/edit", { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 })
    await expectRights("PATCH /api/profile/pin", { visitor: 401, student: 422 }, { body: { pin: "" } })
  }),
)

it.each([
  ["teacher", "Votre code secret est changé."],
  ["student", "Ton code secret est changé."],
  ["school_admin", "Votre code secret est changé."],
  ["team", "Votre code secret est changé."],
] as const)("%s : le nouveau code est posé, une session neuve remplace les autres, tracé sans aucune donnée", (role, message) =>
  inRollback(async () => {
    const person = await signInAs(role, { pin_digest })
    await clientFor(person.user)
    const before = await sessionIds(person)

    const { status, json, text } = await change(person)

    expect([status, json]).toEqual([200, { redirect: "/profile", flash: { kind: "notice", message } }])
    expectNoPin(text)
    expect([await opensWith(person, "1357"), await opensWith(person, "2468")]).toEqual([true, false])
    const after = await sessionIds(person)
    expect([before.length, after.length]).toEqual([2, 1])
    expect(before).not.toContain(after[0])
    const [event] = await audits()
    expect(event).toMatchObject({ actor_id: person.user.id, subject_type: "User", subject_id: person.user.id, metadata: {} })
    // La session renouvelée continue ; l'équipe garde son second facteur vérifié.
    expect((await person.get("/api/profile/pin/edit")).json).toEqual({})
  })(),
)

it(
  "l'abonnement de ce navigateur suit la nouvelle session, les autres sont supprimés",
  inRollback(async () => {
    const student = await signInAs("student", { pin_digest })
    const [current = 0] = await sessionIds(student)
    await clientFor(student.user)
    const other = (await sessionIds(student)).at(-1) ?? null
    const kept = await create("push_subscriptions", { user_id: student.user.id, session_id: current })
    await create("push_subscriptions", { user_id: student.user.id, session_id: other })
    await create("push_subscriptions", { user_id: student.user.id, session_id: null })

    await change(student)

    const [session] = await sessionIds(student)
    const rows = await db().selectFrom("push_subscriptions").select(["id", "session_id"]).where("user_id", "=", student.user.id).execute()
    expect(rows).toEqual([{ id: kept.id, session_id: session }])
  }),
)

it.each(["teacher", "school_admin"] as const)("%s : un code actuel faux est dit en alerte et compte comme une connexion manquée", (role) =>
  inRollback(async () => {
    const person = await signInAs(role, { pin_digest })
    const { status, json, text } = await change(person, { current_pin: "9753" })
    expect([status, json]).toEqual([422, { errors: { base: ["Code secret incorrect."] } }])
    expectNoPin(text)
    expect(await db().selectFrom("login_attempts").selectAll().execute()).toMatchObject([
      { contact: person.user.contact, succeeded: false, kind: "pin" },
    ])
    await expectPinKept(person)
  })(),
)

it(
  "confirmation différente, format faux, champ vide, code inchangé : refusés sous leur champ",
  inRollback(async () => {
    const teacher = await signInAs("teacher", { pin_digest })
    const cases: [object, object][] = [
      [{ pin_confirmation: "1358" }, { pin_confirmation: ["Les deux codes secrets ne sont pas identiques."] }],
      [{ pin: "13579", pin_confirmation: "13579" }, { pin: ["Le code secret compte 4 chiffres."] }],
      [{ pin: "", pin_confirmation: "" }, { pin: ["Le nouveau code secret, à 4 chiffres, est obligatoire."] }],
      [{ current_pin: "" }, { current_pin: ["Le code secret actuel est obligatoire."] }],
      [{ pin: "2468", pin_confirmation: "2468" }, { pin: ["C'est déjà le code secret de ce compte."] }],
    ]
    for (const [entry, errors] of cases) {
      const { status, json } = await change(teacher, entry)
      expect([status, json]).toEqual([422, { errors }])
    }
    await expectPinKept(teacher)
  }),
)

it(
  "l'échec qui verrouille le compte ferme cette session et ramène à la connexion avec le message",
  inRollback(async () => {
    const teacher = await signInAs("teacher", { pin_digest })
    const [current] = await sessionIds(teacher)
    await clientFor(teacher.user)
    const others = (await sessionIds(teacher)).filter((id) => id !== current)
    for (let count = 0; count < 4; count++)
      await create("login_attempts", {
        contact: teacher.user.contact ?? "",
        user_id: teacher.user.id,
        kind: "pin",
        succeeded: false,
        created_at: new Date(),
      })

    const { status, json } = await change(teacher, { current_pin: "9753" })

    expect([status, json]).toEqual([401, { redirect: "/login", flash: { kind: "alert", message: t("errors.locked.until_recovery") } }])
    expect(await sessionIds(teacher)).toEqual(others)
    expect(await audits("login.locked")).toMatchObject([{ subject_id: teacher.user.id }])
    await expectPinKept(teacher)
    expect((await teacher.get("/api/profile/pin/edit")).status).toBe(401)
  }),
)
