import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import schoolStaffRegistrations from "#server/api/identity/school-staff-registrations.routes.ts"
import { signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { accounts, auditsOf, canSignIn, RATE_LIMITED, refused, userWith } from "./support.ts"

withDatabase()
testApp(schoolStaffRegistrations)

const PATH = "/api/school-staff-signup"
const CONTACT = "0701020304"
const input = (given: Record<string, string> = {}) => ({
  last_name: "Kouassi",
  first_name: "Aya Marie",
  gender: "female",
  contact: "07 01 02 03 04",
  pin: "4821",
  pin_confirmation: "4821",
  school_code: "K7M-4QZ",
  position: "secretary",
  ...given,
})
const school = () => create("schools", { name: "Lycée Classique d'Abidjan", school_code: "k7m4qz" })
type Direction = { joined_via?: string; position?: string; archived_at?: Date }
async function direction(schoolId: number, { joined_via = "code", position = "deputy", archived_at }: Direction = {}, last_name = "Koné") {
  const user = await create("users", { role: "school_admin", last_name })
  await create("school_staffs", {
    user_id: user.id,
    school_id: schoolId,
    joined_via,
    position,
    ...(archived_at && { archived_at, archived_by_id: user.id }),
  })
}

it(
  "la page s'ouvre à un visiteur ; une personne connectée va à son accueil",
  inRollback(async () => {
    expect(await visitor().get(PATH)).toMatchObject({ status: 200, json: {} })
    expect((await (await signInAs("school_admin")).get(PATH)).json).toEqual({ redirect: "/school-admin/classrooms" })
    // Une session sans second facteur suffit à être « connecté ».
    expect((await (await signInAs("team", {}, { isVerified: false })).get(PATH)).json).toEqual({
      redirect: "/identity/second-factor/enrollment/new",
    })
  }),
)

it(
  "ID-01 : le code saisi librement crée la direction, rattachée par le code, connectée, au travail des élèves",
  inRollback(async () => {
    const { id } = await school()
    const client = visitor()
    expect(await client.post(PATH, input({ school_code: " k7m 4QZ " }))).toMatchObject({
      status: 200,
      json: {
        redirect: "/school-admin/classrooms",
        flash: { kind: "notice", message: "Bienvenue ! Votre compte de direction est créé." },
      },
    })
    const admin = await userWith(CONTACT)
    expect(admin).toMatchObject({
      role: "school_admin",
      team_role: null,
      last_name: "Kouassi",
      first_name: "Aya Marie",
      gender: "female",
    })
    expect(await db().selectFrom("school_staffs").selectAll().execute()).toMatchObject([
      { school_id: id, joined_via: "code", archived_at: null, invited_by_id: null, position: "secretary" },
    ])
    expect(await canSignIn(CONTACT, "4821")).toBe(true)
    expect(await db().selectFrom("sessions").select("user_id").execute()).toEqual([{ user_id: admin?.id }])
    expect(await auditsOf("school_staff.registered")).toMatchObject([
      {
        actor_id: admin?.id,
        subject_type: "User",
        subject_id: admin?.id,
        metadata: { school_id: id, joined_via: "code", position: "secretary" },
      },
    ])
    // Le navigateur est bien connecté.
    expect((await client.get(PATH)).json).toEqual({ redirect: "/school-admin/classrooms" })
  }),
)

it(
  "un rôle ajouté à la main est ignoré",
  inRollback(async () => {
    await school()
    expect((await visitor().post(PATH, input({ role: "team", team_role: "admin", material_slug: "svt" }))).status).toBe(200)
    expect(await db().selectFrom("users").select(["role", "team_role"]).execute()).toEqual([{ role: "school_admin", team_role: null }])
  }),
)

it(
  "ID-02 : 3 directions actives par le code et 1 invitée : la quatrième est refusée, sans compte ni session",
  inRollback(async () => {
    const { id } = await school()
    for (const joined_via of ["code", "code", "code", "invitation"]) await direction(id, { joined_via })
    const before = await accounts()
    const client = visitor()
    refused(await client.post(PATH, input()), {
      base: ["Votre établissement a déjà 3 comptes direction créés avec son code. Contactez l'équipe Lnclass."],
    })
    expect(await accounts()).toBe(before)
    expect(await auditsOf("school_staff.registered")).toEqual([])
    expect(client.cookies.has("session_token")).toBe(false)
  }),
)

it(
  "ID-03 : 2 actives par le code, 1 archivée et 4 invitées : le compte est créé",
  inRollback(async () => {
    const { id } = await school()
    for (let index = 0; index < 2; index++) await direction(id)
    await direction(id, { archived_at: new Date(Date.now() - 86_400_000) })
    for (let index = 0; index < 4; index++) await direction(id, { joined_via: "invitation" })
    expect((await visitor().post(PATH, input())).status).toBe(200)
    const byCode = db().selectFrom("school_staffs").select("id").where("joined_via", "=", "code").where("archived_at", "is", null)
    expect(await byCode.execute()).toHaveLength(3)
  }),
)

const UNKNOWN = "Code d'établissement invalide. Vérifiez-le auprès de vos enseignants."
const MALFORMED = "Code d'établissement invalide. Il compte 6 caractères, par exemple K7M-4QZ."
it.each([
  ["ID-05 : brouillon", "XYZ-789", UNKNOWN],
  ["ID-05 : inactif", "ABC-234", UNKNOWN],
  ["ID-05 : inconnu", "ZZZ-999", UNKNOWN],
  ["vide", "", "Saisissez le code de votre établissement."],
  ["trop court", "k7m4q", MALFORMED],
  ["ancien code de classe", "KFM 37", MALFORMED],
])("code d'établissement %s : refusé, aucun compte", (_, school_code, message) =>
  inRollback(async () => {
    await school()
    await create("schools", { status: "draft", school_code: "xyz789" })
    await create("schools", { status: "inactive", school_code: "abc234" })
    refused(await visitor().post(PATH, input({ school_code })), { school_code: [message] })
    expect(await userWith(CONTACT)).toBeUndefined()
  })(),
)

it(
  "ID-06 : un numéro déjà lié à un compte est refusé avec son message",
  inRollback(async () => {
    await school()
    await create("users", { role: "teacher", contact: CONTACT })
    refused(await visitor().post(PATH, input()), { contact: ["Ce numéro a déjà un compte Lnclass. Utilisez un autre numéro."] })
    expect(await accounts()).toBe(1)
    expect(await db().selectFrom("school_staffs").select("id").execute()).toEqual([])
  }),
)

it(
  "ED-10 : sans fonction, ou avec une fonction forgée, refusé sous le groupe",
  inRollback(async () => {
    await school()
    const { position: _, ...without } = input()
    for (const body of [without, input({ position: "principal" })])
      refused(await visitor().post(PATH, body), { position: ["Choisissez votre fonction."] })
    expect(await accounts()).toBe(0)
  }),
)

it(
  "ED-11, ED-12 : un deuxième chef est refusé sans nommer le premier ; un éducateur s'inscrit",
  inRollback(async () => {
    const { id } = await school()
    await direction(id, { position: "head" }, "Kouamé")
    const reply = await visitor().post(PATH, input({ position: "head" }))
    refused(reply, {
      position: [
        "Votre établissement a déjà un chef d'établissement sur Lnclass. Choisissez votre fonction ou contactez l'équipe Lnclass.",
      ],
    })
    expect(reply.text).not.toContain("Kouamé")
    expect(await userWith(CONTACT)).toBeUndefined()
    expect((await visitor().post(PATH, input({ position: "educator" }))).status).toBe(200)
  }),
)

it(
  "deux codes secrets différents : refusé, sans rendre le code ; un corps vide répond 400",
  inRollback(async () => {
    await school()
    const reply = await visitor().post(PATH, input({ school_code: "k7m 4qz", pin_confirmation: "1357" }))
    refused(reply, { pin_confirmation: ["Les deux codes secrets ne sont pas identiques."] })
    expect(reply.text).not.toMatch(/4821|1357/)
    expect((await visitor().post(PATH, { role: "team" })).status).toBe(400)
  }),
)

it(
  "une personne connectée qui envoie le formulaire est refusée",
  inRollback(async () => {
    await school()
    expect((await (await signInAs("teacher")).post(PATH, input())).status).toBe(403)
    expect(await userWith(CONTACT)).toBeUndefined()
  }),
)

it(
  "ID-07 : la sixième inscription d'une minute reçoit 429 ; une autre adresse s'inscrit encore",
  inRollback(async () => {
    await school()
    for (let sent = 0; sent < 5; sent++) expect((await visitor().post(PATH, input({ pin_confirmation: "1357" }))).status).toBe(422)
    refused(await visitor().post(PATH, input()), { base: [RATE_LIMITED] }, 429)
    expect(await userWith(CONTACT)).toBeUndefined()
    expect((await visitor().post(PATH, input(), { headers: { "X-Forwarded-For": "41.0.0.2" } })).status).toBe(200)
  }),
)
