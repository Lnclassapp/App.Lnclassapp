import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { hashSync } from "@node-rs/bcrypt"
import { beforeAll, expect, it } from "vitest"
import { t } from "#i18n/server.ts"
import profileContacts from "#server/api/identity/profile-contacts.routes.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { clientFor, expectRights, type SignedInClient, signInAs, testApp, withDatabase } from "../../../support/index.ts"

const [OLD, NEW] = ["0101020304", "0711223344"]
const pin_digest = hashSync("2468", { cost: 4 })
withDatabase()
beforeAll(() => void testApp(profileContacts))

const signIn = (role: "student" | "team" = "student") => signInAs(role, { contact: OLD, pin_digest })
const change = (client: SignedInClient, entry: object = {}) =>
  client.patch("/api/profile/contact", { current_pin: "2468", contact: "07 11 22 33 44", contact_confirmation: NEW, ...entry })
const contactOf = async ({ user }: SignedInClient) =>
  (await db().selectFrom("users").select("contact").where("id", "=", user.id).executeTakeFirstOrThrow()).contact
const sessionsOf = ({ user }: SignedInClient) => db().selectFrom("sessions").select("id").where("user_id", "=", user.id).execute()
const audits = () => db().selectFrom("audit_events").selectAll().where("action", "=", "contact.changed").execute()
const failures = () => db().selectFrom("login_attempts").selectAll().where("succeeded", "=", false).execute()
const expectNothingWritten = async (client: SignedInClient) => {
  expect(await contactOf(client)).toBe(OLD)
  expect(await audits()).toEqual([])
}

it(
  "tout compte connecté ouvre la fenêtre, un visiteur non",
  inRollback(async () => {
    await expectRights("GET /api/profile/contact/edit", { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 })
    await expectRights("PATCH /api/profile/contact", { visitor: 401, student: 422 }, { body: { contact: "" } })
  }),
)

it(
  "le nouveau numéro remplace l'ancien, ferme les autres sessions et renouvelle celle en cours",
  inRollback(async () => {
    const student = await signIn()
    await clientFor(student.user)
    const before = await sessionsOf(student)
    const token = student.cookies.get("session_token")

    const { status, json } = await change(student)

    expect([status, json]).toEqual([200, { redirect: "/profile", flash: { kind: "notice", message: "Ton numéro est changé." } }])
    expect(await contactOf(student)).toBe(NEW)
    const after = await sessionsOf(student)
    expect([before.length, after.length]).toEqual([2, 1])
    expect(before).not.toContainEqual(after[0])
    expect(student.cookies.get("session_token")).not.toBe(token)
    expect((await student.get("/api/profile/contact/edit")).status).toBe(200)
    // Le journal garde les deux numéros masqués, jamais un code.
    const [event] = await audits()
    expect(event).toMatchObject({
      actor_id: student.user.id,
      subject_id: student.user.id,
      subject_type: "User",
      metadata: { from: "********04", to: "********44" },
    })
    expect(JSON.stringify(event)).not.toContain("2468")
    const users = new UserRepository()
    expect(await users.authenticate({ contact: OLD, pin: "2468" })).toBeNull()
    expect((await users.authenticate({ contact: NEW, pin: "2468" }))?.id).toBe(student.user.id)
  }),
)

it(
  "un membre de l'équipe garde son second facteur vérifié",
  inRollback(async () => {
    const member = await signIn("team")
    expect((await change(member)).json).toMatchObject({ redirect: "/profile", flash: { message: "Votre numéro est changé." } })
    expect((await member.get("/api/profile/contact/edit")).json).toEqual({})
  }),
)

it(
  "un code faux est dit en alerte, compte comme une connexion manquée et n'écrit rien",
  inRollback(async () => {
    const student = await signIn()
    await clientFor(student.user)
    const { status, json } = await change(student, { current_pin: "1357" })
    expect([status, json]).toEqual([422, { errors: { base: ["Code secret incorrect."] } }])
    expect(await failures()).toMatchObject([{ contact: OLD, kind: "pin" }])
    expect(await sessionsOf(student)).toHaveLength(2)
    await expectNothingWritten(student)
  }),
)

it(
  "le code faux qui verrouille le compte ferme la session et ramène à la connexion",
  inRollback(async () => {
    const student = await signIn()
    for (let count = 0; count < 4; count++)
      await create("login_attempts", { contact: OLD, user_id: student.user.id, kind: "pin", succeeded: false, created_at: new Date() })
    const { status, json, headers } = await change(student, { current_pin: "1357" })
    expect([status, json]).toEqual([401, { redirect: "/login", flash: { kind: "alert", message: t("errors.locked.until_recovery") } }])
    expect(headers.get("Clear-Site-Data")).toBe('"cache"')
    expect(await sessionsOf(student)).toEqual([])
    expect(student.cookies.has("session_token")).toBe(false)
    await expectNothingWritten(student)
  }),
)

it(
  "une saisie refusée est dite sous son champ, sans coûter un essai de code",
  inRollback(async () => {
    const student = await signIn()
    const cases: [object, object][] = [
      [{ contact_confirmation: "0711223345" }, { contact_confirmation: ["Les deux numéros ne sont pas identiques."] }],
      [
        { contact: "08 11 22 33 44", contact_confirmation: "0811223344" },
        { contact: ["Un numéro ivoirien compte 10 chiffres, par exemple 05 01 02 03 04."] },
      ],
      [{ contact: "01 01 02 03 04", contact_confirmation: OLD }, { contact: ["C'est déjà le numéro de ce compte."] }],
      [{ current_pin: "" }, { current_pin: ["Le code secret actuel est obligatoire."] }],
    ]
    for (const [entry, errors] of cases) {
      const { status, json } = await change(student, entry)
      expect([status, json]).toEqual([422, { errors }])
    }
    expect(await failures()).toEqual([])
    await expectNothingWritten(student)
  }),
)

it(
  "un numéro déjà pris reçoit un message neutre, en alerte",
  inRollback(async () => {
    const student = await signIn()
    await create("users", { role: "teacher", contact: "0500000001" })
    const { status, json } = await change(student, { contact: "0500000001", contact_confirmation: "0500000001" })
    expect([status, json]).toEqual([422, { errors: { base: ["Ce numéro ne peut pas être utilisé."] } }])
    await expectNothingWritten(student)
  }),
)
