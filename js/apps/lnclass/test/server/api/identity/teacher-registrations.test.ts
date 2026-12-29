import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { beforeAll, expect, it } from "vitest"
import type { TeacherRegistrationForm } from "#contracts/identity/teacher-registrations.ts"
import teacherRegistrations from "#server/api/identity/teacher-registrations.routes.ts"
import { SECOND_FACTOR_ENROLLMENT_PATH } from "#server/http/paths.ts"
import { type Client, clientFor, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { knownVisitor, userOf, VISITOR_ID } from "../classroom/signup-support.ts"
import { ENTRY_ROUTES, fromIp, MINUTE, RATE_LIMITED, signIn, travel } from "./sign-in-support.ts"
import { accounts, canSignIn, refused } from "./support.ts"
import { attachments, joinedVia, referralTokenOf, schoolTokenOf } from "./teacher-support.ts"

withDatabase()
beforeAll(() => void testApp([teacherRegistrations, ...ENTRY_ROUTES]))

type Reply = TeacherRegistrationForm & { redirect?: string; flash?: { kind: string; message: string } }
type Fields = Record<string, unknown>
const SIGNUP = "/api/teacher-signup"
const CONTACT = "0501020304"
const WELCOMED = { redirect: "/teachers", flash: { kind: "notice", message: "Bienvenue ! Sélectionnez vos classes pour commencer." } }
const CLOSED = "Cet établissement n'accepte pas d'inscription. Choisissez-en un autre."
const NO_SCHOOL = { school_public_id: "" }

async function setup() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const school = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody", school_code: "k7m4qz" })
  const material = await create("materials", { name: "SVT", shortname: "SVT" })
  const body = (overrides: Fields = {}): Fields => ({
    last_name: "KOUASSI",
    first_name: "Aya Marie",
    gender: "female",
    contact: "05 01 02 03 04",
    pin: "4821",
    school_public_id: school.public_id,
    material_slug: material.slug,
    ...overrides,
  })
  /** Chaque envoi vient d'une autre adresse, sauf si on la donne : cinq par minute suffisent à un humain, pas à un tableau. */
  let sends = 0
  const register = (overrides: Fields = {}, client: Client = visitor(), ip = `203.0.113.${++sends}`) =>
    client.post<Reply>(SIGNUP, body(overrides), fromIp(ip))
  const colleague = (overrides: Parameters<typeof signInAs>[1] = {}, schoolId = school.id) => signInAs("teacher", overrides, { schoolId })
  return { drena, school, material, body, register, colleague }
}
const page = (search = "?confirmed=1", client: Client = visitor()) => client.get<Reply>(`${SIGNUP}${search}`)
const openLink = (token: string, client: Client = visitor(), search = "") => client.get<Reply>(`/api/i/${token}${search}`)
const newTeacher = async () => {
  const user = await userOf(CONTACT)
  if (!user) throw new Error("aucun compte créé")
  return user
}
const referrals = () => db().selectFrom("referrals").selectAll().orderBy("id").execute()
const SCHOOL_ROW = (school: { public_id: string; name: string }) => ({
  publicId: school.public_id,
  name: school.name,
  drenaName: "Abidjan 1",
})

it(
  "sans numéro gardé ni recherche, /teacher-signup renvoie à /teacher ; « confirmed » et une recherche ouvrent le formulaire",
  inRollback(async () => {
    const { material } = await setup()
    for (const search of ["", "?confirmed=0", "?confirmed=1&confirmed=0", "?school_q=%20"])
      expect((await page(search)).json, search).toEqual({ redirect: "/teacher" })
    expect((await page()).json).toEqual({
      stage: "registration",
      entryContact: null,
      invite: null,
      inviteInvalid: false,
      values: { contact: "", material_slug: null, last_name: null, first_name: null, gender: null },
      materials: [{ slug: material.slug, name: "SVT" }],
      search: { chosen: null, result: null, term: null },
      errors: {},
    })
    expect((await page("?school_q=cocody")).status).toBe(200)
  }),
)

it(
  "CA-10 : sans JavaScript, la recherche revient en GET et liste les établissements actifs, avec leur DRENA",
  inRollback(async () => {
    const { drena, school } = await setup()
    await create("schools", { drena_id: drena.id, name: "Lycée Moderne fermé", status: "inactive" })
    const search = { chosen: null, result: { rows: [SCHOOL_ROW(school)], more: false }, term: "lycée moderne" }
    expect((await page(`?school_q=${encodeURIComponent("lycée moderne")}`)).json.search).toEqual(search)
  }),
)

it(
  "IE-01, IE-23 : la voie standard rattache aussitôt, sans demande ; session ouverte, une ligne d'audit",
  inRollback(async () => {
    const { school, material, register } = await setup()
    const client = visitor()
    expect((await register({}, client)).json).toEqual(WELCOMED)
    const user = await newTeacher()
    expect(user).toMatchObject({ role: "teacher", team_role: null, last_name: "KOUASSI", first_name: "Aya Marie", gender: "female" })
    expect([await attachments(user.id), await joinedVia(user)]).toEqual([[[school.id, true]], "standard"])
    expect(await db().selectFrom("school_join_requests").select("id").execute()).toEqual([])
    expect(await canSignIn(CONTACT, "4821")).toBe(true)
    const audits = await db().selectFrom("audit_events").selectAll().execute()
    const metadata = { change: "teacher_joined", via: "standard" }
    expect(audits).toMatchObject([{ action: "school.changed", actor_id: user.id, subject_type: "School", subject_id: school.id, metadata }])
    const materials = await db().selectFrom("teacher_school_materials").selectAll().execute()
    expect(materials).toMatchObject([{ teacher_id: user.id, school_id: school.id, material_id: material.id }])
    // Le cookie de session est posé : la page d'inscription ramène à l'accueil.
    expect((await page("?confirmed=1", client)).json).toEqual({ redirect: "/teachers" })
  }),
)

it(
  "le formulaire ouvert, le lien ouvert et l'inscription laissent leurs faits d'usage",
  inRollback(async () => {
    const { school, register } = await setup()
    const client = knownVisitor()
    await page("?confirmed=1", client)
    await openLink(school.team_invite_token, client)
    await register({}, client)
    expect(await events("signup_started")).toMatchObject([{ visitor_id: VISITOR_ID, properties: { source: "whatsapp", flow: "teacher" } }])
    const [opened, ...others] = await events("invite_opened")
    expect([opened?.properties, others]).toEqual([{ kind: "teacher_link" }, []])
    expect(JSON.stringify(opened)).not.toContain(school.team_invite_token)
    expect(await events("signup_completed")).toHaveLength(1)
  }),
)

it(
  "CA-J3 : une seule matière ; une seconde, un rôle ou une voie forgés sont ignorés",
  inRollback(async () => {
    const { material, register } = await setup()
    const other = await create("materials", { name: "Physique-Chimie", shortname: "PC" })
    const forged = { second_material_slug: material.slug, role: "team", team_role: "admin", joined_via: "team" }
    expect((await register({ material_slug: other.slug, ...forged })).json).toEqual(WELCOMED)
    const user = await newTeacher()
    expect([user.role, user.team_role, await joinedVia(user)]).toEqual(["teacher", null, "standard"])
    const rows = await db().selectFrom("teacher_school_materials").select("material_id").execute()
    expect(rows).toEqual([{ material_id: other.id }])
  }),
)

it(
  "IE-03, IE-17 : les noms gardent leur casse, espaces réduits ; « +225 … » est enregistré nettoyé",
  inRollback(async () => {
    const { register } = await setup()
    await register({ last_name: " N'GUESSAN ", first_name: "Konan  Jean-Baptiste", contact: "+225 07 01 02 03 04" })
    expect(await userOf("0701020304")).toMatchObject({ last_name: "N'GUESSAN", first_name: "Konan Jean-Baptiste", role: "teacher" })
  }),
)

it(
  "chaque champ refusé le dit à sa place, en 422, sans créer de compte",
  inRollback(async () => {
    const { register } = await setup()
    const before = await accounts()
    const cases: [Fields, Record<string, string[]>][] = [
      [{ contact: "" }, { contact: ["Saisissez votre numéro de téléphone."] }],
      [{ pin: "12" }, { pin: ["Le code secret compte 4 chiffres."] }],
      [{ first_name: "  " }, { first_name: ["Saisissez votre ou vos prénoms."] }],
      [
        { last_name: "", first_name: "Aya 2" },
        {
          last_name: ["Saisissez votre nom."],
          first_name: ["Les prénoms ne contiennent que des lettres, des espaces, des apostrophes et des tirets."],
        },
      ],
      [{ gender: null }, { gender: ["Choisissez votre genre."] }],
      [{ material_slug: "" }, { material_slug: ["Choisissez la matière que vous enseignez."] }],
      [{ material_slug: "latin" }, { material_slug: ["Cette matière n'existe pas. Choisissez-en une autre."] }],
      [NO_SCHOOL, { school_public_id: ["Choisissez votre établissement."], drena_public_id: [CLOSED] }],
    ]
    for (const [overrides, errors] of cases) refused(await register(overrides), errors)
    expect(await accounts()).toBe(before)
  }),
)

it(
  "un corps sans aucun champ connu est mal formé : 400",
  inRollback(async () => {
    await setup()
    expect((await visitor().post(SIGNUP, { role: "team" })).status).toBe(400)
  }),
)

it(
  "IE-19 : la saisie refusée revient telle que tapée, l'établissement encore choisi, jamais le code secret",
  inRollback(async () => {
    const { school, material, register } = await setup()
    const { status, json, text } = await register({ contact: "+225 07 01 02 03 04", pin: "12a4" })
    expect([status, json.values, json.search]).toEqual([
      422,
      { contact: "+225 07 01 02 03 04", material_slug: material.slug, last_name: "KOUASSI", first_name: "Aya Marie", gender: "female" },
      { chosen: SCHOOL_ROW(school), result: null, term: null },
    ])
    expect(text).not.toContain("12a4")
  }),
)

it(
  "IE-11 : un établissement en brouillon, inactif ou inconnu : le même message, aucun choisi",
  inRollback(async () => {
    const { drena, school, register } = await setup()
    const closed = await create("schools", { drena_id: drena.id, status: "inactive" })
    const draft = await create("schools", { drena_id: drena.id, status: "draft" })
    // Devenu inactif entre la recherche et l'envoi.
    await db().updateTable("schools").set({ status: "inactive" }).where("id", "=", school.id).execute()
    for (const school_public_id of [closed.public_id, draft.public_id, "sch-inconnu", school.public_id]) {
      const reply = await register({ school_public_id })
      refused(reply, { drena_public_id: [CLOSED] })
      expect(reply.json.search?.chosen).toBeNull()
    }
  }),
)

it(
  "CA-8 : la DRENA vient de l'établissement choisi, quelle que soit celle envoyée",
  inRollback(async () => {
    const { drena, register } = await setup()
    const elsewhere = await create("schools", { drena_id: (await create("drenas", { name: "Tiassalé" })).id })
    expect((await register({ drena_public_id: drena.public_id, school_public_id: elsewhere.public_id })).json).toEqual(WELCOMED)
    expect(await attachments((await newTeacher()).id)).toEqual([[elsewhere.id, true]])
  }),
)

it(
  "IE-06 : le lien d'un collègue montre l'établissement et sa DRENA, jamais son identifiant ni son code",
  inRollback(async () => {
    const { school, colleague } = await setup()
    const token = await schoolTokenOf((await colleague()).user)
    const { json, text } = await openLink(token)
    expect(json).toMatchObject({
      invite: { token, preview: { schoolName: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" } },
      inviteInvalid: false,
      search: null,
    })
    expect(text).not.toMatch(/k7m4qz|K7M-4QZ/i)
    expect(text).not.toContain(school.public_id)
  }),
)

it(
  "IE-06 : par ce lien, rattaché à son établissement, voie « colleague », parrainage compté",
  inRollback(async () => {
    const { school, register, colleague } = await setup()
    const { user: referrer } = await colleague()
    expect((await register({ invite_token: await schoolTokenOf(referrer), school_public_id: null })).json).toEqual(WELCOMED)
    const user = await newTeacher()
    expect([await attachments(user.id), await joinedVia(user)]).toEqual([[[school.id, true]], "colleague"])
    expect(await referrals()).toMatchObject([{ referrer_id: referrer.id, referee_id: user.id, school_id: school.id, source: "link" }])
  }),
)

it(
  "ME-27 : le lien de parrainage nomme le collègue et laisse chercher l'établissement",
  inRollback(async () => {
    const { school, colleague } = await setup()
    const token = await referralTokenOf((await colleague({ first_name: "Awa", last_name: "Traoré" })).user)
    const { json } = await openLink(token)
    expect(json).toMatchObject({ invite: { token, sponsor: "Awa Traoré" }, inviteInvalid: false, search: { result: null } })
    expect((await openLink(token, visitor(), "?school_q=cocody")).json.search?.result?.rows).toEqual([SCHOOL_ROW(school)])
  }),
)

it(
  "ME-28 : par le parrainage, l'établissement choisi, source « sponsor » ; sans établissement, l'erreur garde le parrain",
  inRollback(async () => {
    const { school, register, colleague } = await setup()
    const { user: referrer } = await colleague({ first_name: "Awa", last_name: "Traoré" }, (await create("schools")).id)
    const invite_token = await referralTokenOf(referrer)
    const refusal = await register({ invite_token, school_public_id: null })
    refused(refusal, { school_public_id: ["Choisissez votre établissement."], drena_public_id: [CLOSED] })
    expect(refusal.json.invite).toEqual({ token: invite_token, sponsor: "Awa Traoré" })
    expect(await referrals()).toEqual([])

    await register({ invite_token })
    const user = await newTeacher()
    expect([await attachments(user.id), await joinedVia(user)]).toEqual([[[school.id, true]], "colleague"])
    expect(await referrals()).toMatchObject([{ referrer_id: referrer.id, school_id: school.id, source: "sponsor" }])
  }),
)

it(
  "IE-07, IE-08 : les liens de la direction et de l'équipe donnent leur voie, sans parrainage",
  inRollback(async () => {
    const { school, register } = await setup()
    const links = { direction: school.direction_invite_token, team: school.team_invite_token }
    for (const [index, [channel, invite_token]] of Object.entries(links).entries()) {
      const contact = `05010203${10 + index}`
      await register({ invite_token, contact, school_public_id: null })
      const user = await userOf(contact)
      expect([user && (await joinedVia(user)), user && (await attachments(user.id))]).toEqual([channel, [[school.id, true]]])
    }
    expect(await referrals()).toEqual([])
  }),
)

it(
  "IE-09 : un lien inconnu, mal formé, d'un établissement fermé ou d'un collègue parti ouvre la voie standard, sans nom",
  inRollback(async () => {
    const { drena, colleague } = await setup()
    const closed = await create("schools", { drena_id: drena.id, name: "Lycée fermé", status: "inactive" })
    const { user: withdrawn } = await colleague({ anonymized_at: new Date() })
    const tokens = [
      "cccccccccccc",
      "not-a-token",
      closed.team_invite_token,
      await schoolTokenOf(withdrawn),
      await referralTokenOf(withdrawn),
    ]
    for (const token of tokens) {
      const { status, json, text } = await openLink(token)
      expect([status, json.invite, json.inviteInvalid, json.search?.result], token).toEqual([200, null, true, null])
      expect(text).not.toContain("Lycée fermé")
    }
  }),
)

it(
  "IE-09 : un lien devenu invalide avant l'envoi : l'établissement choisi, voie « standard »",
  inRollback(async () => {
    const { drena, school, register, colleague } = await setup()
    const closed = await create("schools", { drena_id: drena.id, status: "inactive" })
    const { user: referrer } = await colleague({}, closed.id)
    await register({ invite_token: await schoolTokenOf(referrer) })
    const user = await newTeacher()
    expect([await joinedVia(user), await attachments(user.id), await referrals()]).toEqual(["standard", [[school.id, true]], []])
  }),
)

it(
  "une erreur après un lien valable garde son établissement et son jeton",
  inRollback(async () => {
    const { school, register } = await setup()
    const token = school.team_invite_token
    const { status, json } = await register({ invite_token: token, pin: "12" })
    const preview = { schoolName: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" }
    expect([status, json.invite, json.search, json.errors]).toEqual([
      422,
      { token, preview },
      null,
      { pin: ["Le code secret compte 4 chiffres."] },
    ])
  }),
)

it(
  "IE-12 : un numéro déjà pris, quel que soit le rôle : le même message, sans rien révéler",
  inRollback(async () => {
    const { register } = await setup()
    for (const role of ["teacher", "student", "school_admin"] as const) {
      const existing = await create("users", { role, contact: CONTACT })
      const before = await accounts()
      refused(await register(), { contact: ["Ce numéro est déjà utilisé."] })
      expect([await accounts(), (await userOf(CONTACT))?.role]).toEqual([before, role])
      await db().deleteFrom("users").where("id", "=", existing.id).execute()
    }
  }),
)

it(
  "une voie forgée avec un jeton valable reste celle du jeton",
  inRollback(async () => {
    const { register, colleague } = await setup()
    await register({ joined_via: "direction", invite_token: await referralTokenOf((await colleague()).user) })
    expect(await joinedVia(await newTeacher())).toBe("colleague")
  }),
)

it(
  "IE-02 : l'ancienne adresse /e/<code> n'existe plus",
  inRollback(async () => {
    await setup()
    expect((await visitor().get("/api/e/K7M-4QZ")).status).toBe(404)
  }),
)

it(
  "IE-13 : connecté, la page ramène à l'accueil ; un lien propose de rejoindre, à un enseignant rattaché seulement ; l'envoi est refusé",
  inRollback(async () => {
    const { school, register } = await setup()
    const teacher = await signInAs("teacher")
    const token = school.team_invite_token
    expect((await page("?confirmed=1", teacher)).json).toEqual({ redirect: "/teachers" })
    expect((await openLink(token, teacher)).json).toEqual({ redirect: `/teachers/schools/join/${token}` })
    expect((await register({}, teacher)).status).toBe(403)
    expect(await userOf(CONTACT)).toBeUndefined()

    expect((await openLink(token, await signInAs("teacher", {}, { schoolId: null }))).json).toEqual({ redirect: "/account/pending" })
    expect((await openLink(token, await signInAs("student"))).json).toEqual({ redirect: "/students" })
    const unverified = await clientFor(await create("users", { role: "team" }), { isVerified: false })
    expect((await openLink(token, unverified)).json).toEqual({ redirect: SECOND_FACTOR_ENROLLMENT_PATH })
  }),
)

it(
  "un sixième essai dans la minute : 429 dans le formulaire, la saisie gardée",
  inRollback(async () => {
    const { register } = await setup()
    for (let index = 0; index < 5; index++) expect((await register({ pin: "12" }, visitor(), "203.0.113.200")).status).toBe(422)
    const { status, json, text } = await register({}, visitor(), "203.0.113.200")
    expect([status, json.stage, json.errors, json.values.last_name]).toEqual([429, "registration", { base: [RATE_LIMITED] }, "KOUASSI"])
    expect(text).not.toContain("4821")
    expect(await userOf(CONTACT)).toBeUndefined()
  }),
)

it(
  "le onzième lien ouvert dans la minute : 429 sans établissement ; le formulaire garde son compte",
  inRollback(async () => {
    const { school } = await setup()
    for (let index = 0; index < 10; index++)
      expect((await openLink(index % 2 === 0 ? school.team_invite_token : "cccccccccccc")).status).toBe(200)
    const { status, json } = await openLink(school.team_invite_token)
    expect([status, json]).toEqual([429, { stage: "rate_limited", errors: {} }])
    expect((await page()).status).toBe(200)
  }),
)

const fromLogin = async (client: Client, contact = CONTACT) => {
  await signIn(client, { contact })
  return client
}

it(
  "CA-4 : le numéro sans compte donné à la connexion est rappelé, pas redemandé ; le compte créé, il est oublié",
  inRollback(async () => {
    const { register } = await setup()
    const client = await fromLogin(visitor())
    expect((await page("?confirmed=1", client)).json).toMatchObject({ entryContact: CONTACT, values: { contact: null } })

    const refusal = await register({ first_name: " ", contact: undefined }, client)
    refused(refusal, { first_name: ["Saisissez votre ou vos prénoms."] })
    expect(refusal.json.entryContact).toBe(CONTACT)

    expect((await register({ contact: undefined }, client)).json).toEqual(WELCOMED)
    expect(await canSignIn(CONTACT, "4821")).toBe(true)
    client.cookies.delete("session_token")
    expect((await page("?confirmed=1", client)).json).toMatchObject({ entryContact: null, values: { contact: "" } })
  }),
)

it(
  "CA-4 : pris entre-temps, le numéro gardé est refusé ; passé 30 minutes, il n'est plus repris",
  inRollback(async () => {
    const { register } = await setup()
    const client = await fromLogin(visitor())
    const taken = await create("users", { role: "student", contact: CONTACT })
    refused(await register({ contact: undefined }, client), { contact: ["Ce numéro est déjà utilisé."] })
    await db().deleteFrom("users").where("id", "=", taken.id).execute()
    travel(31 * MINUTE)
    expect((await page("?confirmed=1", client)).json.entryContact).toBeNull()
  }),
)

it(
  "CA-4 : un numéro qui a un compte n'est jamais rappelé ici",
  inRollback(async () => {
    await setup()
    await create("users", { role: "teacher", contact: CONTACT })
    expect((await page("?confirmed=1", await fromLogin(visitor()))).json).toMatchObject({ entryContact: null, values: { contact: "" } })
  }),
)
