import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import { t } from "#i18n/server.ts"
import { InviteCodeRepository } from "#server/infrastructure/classroom/repositories/invite-code-repository.ts"
import { type Client, clientFor, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { countSessions, fromIp, MINUTE, travel } from "../identity/sign-in-support.ts"
import {
  enrolled,
  enterAsNew,
  knownVisitor,
  membershipsOf,
  NEW_CONTACT,
  SIGNUP,
  SIGNUP_ROUTES,
  type SignupReply,
  signupSetup,
  userOf,
  WELCOMED,
} from "./signup-support.ts"

withDatabase()
testApp(SIGNUP_ROUTES)
afterEach(() => void vi.useRealTimers())

const RECAP = { classroomName: "3e 2", schoolName: "Lycée Moderne de Cocody" }
const message = (key: string) => t(`activemodel.errors.models.dtos/classroom/student_registration_input.attributes.${key}`)
const page = async (client: Client = visitor(), search = "") => (await client.get<SignupReply>(`${SIGNUP}${search}`)).json
const query = (fields: Record<string, unknown>) =>
  `?${new URLSearchParams(Object.entries(fields).map(([name, value]) => [`student_registration[${name}]`, String(value)]))}`
/** Les adhésions du nouvel élève : [classe, voie]. */
async function joined(contact = NEW_CONTACT) {
  const user = await userOf(contact)
  return user ? (await membershipsOf(user.id)).map((row) => [row.classroom_id, row.joined_via]) : null
}
const attributionOf = async (contact = NEW_CONTACT) => {
  const user = await userOf(contact)
  return db()
    .selectFrom("signup_attributions")
    .select(["source", "inviter_id", "classroom_id"])
    .where("student_id", "=", user?.id ?? 0)
    .executeTakeFirst()
}

describe("la page", () => {
  it(
    "CA-C1 : sans entrée, trois étapes, tout vide",
    inRollback(async () => {
      expect(await page()).toEqual({
        stage: "registration",
        isEntry: false,
        linkInvalid: false,
        rateLimited: false,
        link: null,
        recap: null,
        values: { last_name: null, first_name: null, gender: null, contact: "" },
        picker: {
          search: { chosen: null, result: null, term: null },
          levels: null,
          levelSlug: null,
          classrooms: null,
          classroomPublicId: null,
        },
        errors: {},
      })
    }),
  )

  it(
    "IL-04 : sans JavaScript, chaque choix renvoyé en GET liste l'étape d'après ; les noms restent, jamais le code secret",
    inRollback(async () => {
      const { school, level, classroom, body } = await signupSetup()
      await create("schools", { name: "Lycée Moderne fermé", status: "inactive" })
      const found = await page(visitor(), "?school_q=lycee%20moderne")
      expect(found.picker?.search).toMatchObject({ chosen: null, term: "lycee moderne", result: { more: false } })
      expect(found.picker?.search.result?.rows.map(({ publicId, drenaName }) => [publicId, drenaName])).toEqual([
        [school.public_id, "Abidjan 1"],
      ])

      const chosen = await page(visitor(), query({ school_public_id: school.public_id }))
      expect(chosen.picker).toMatchObject({ levels: [{ slug: level.slug, name: "3ème" }], classrooms: null })

      const listed = await page(visitor(), query(body({ classroom_public_id: "" })))
      expect(listed.picker).toMatchObject({ levelSlug: level.slug, classroomPublicId: null })
      expect(listed.picker?.classrooms?.map(({ publicId }) => publicId)).toEqual([classroom.public_id])
      expect(listed.values).toEqual({ last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact: "07 01 02 03 04" })
      expect(JSON.stringify(listed)).not.toContain("4821")
    }),
  )

  it(
    "un choix étranger à son parent vide les listes d'après ; une recherche qui ne le liste plus retire l'établissement ; un texte est ignoré",
    inRollback(async () => {
      const { drena, body } = await signupSetup()
      const [other, closed] = [await create("schools"), await create("schools", { drena_id: drena.id, status: "inactive" })]
      for (const [school_public_id, name] of [
        [other.public_id, other.name],
        [closed.public_id, null],
        ["sch-inconnu", null],
      ]) {
        const { picker } = await page(visitor(), query(body({ school_public_id })))
        expect([picker?.search.chosen?.name ?? null, picker?.classrooms], String(school_public_id)).toEqual([name, null])
      }
      const searched = await page(visitor(), `${query(body())}&school_q=korhogo`)
      expect(searched.picker).toMatchObject({ search: { chosen: null, result: { rows: [] } }, levels: null, classrooms: null })
      expect((await page(visitor(), "?student_registration=x")).picker?.levels).toBeNull()
    }),
  )

  it(
    "IL-05, IL-06 : une classe complète est listée comme telle ; un établissement sans classe ne liste aucun niveau",
    inRollback(async () => {
      const { drena, classroom, body } = await signupSetup({ max_students: 1 })
      await enrolled(classroom.id)
      const listed = await page(visitor(), query(body()))
      expect(listed.picker?.classrooms).toEqual([{ publicId: classroom.public_id, name: "3e 2", full: true }])
      const empty = await create("schools", { drena_id: drena.id })
      expect((await page(visitor(), query({ school_public_id: empty.public_id }))).picker?.levels).toEqual([])
    }),
  )

  it(
    "après l'entrée : deux étapes, le numéro ni rappelé ni redemandé ; « Ce n'est pas ta classe ? » oublie le lien",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      const client = await enterAsNew(visitor(), classroom.link_token)
      expect(await page(client)).toEqual({ redirect: `/c/${classroom.link_token}` })
      const free = await page(client, "?other_classroom=1")
      expect(free).toMatchObject({ isEntry: true, link: null, recap: null, linkInvalid: false, values: { contact: null } })
      expect(await page(client)).toMatchObject({ stage: "registration", isEntry: true })
    }),
  )

  it(
    "l'ouvrir écrit signup_started, une fois",
    inRollback(async () => {
      const client = knownVisitor()
      await page(client)
      await page(client)
      expect((await events("signup_started")).map(({ properties }) => properties)).toEqual([{ source: "whatsapp", flow: "registration" }])
    }),
  )
})

describe("l'inscription", () => {
  it(
    "IL-01, IL-03 : par la cascade, l'élève entre aussitôt, connecté, même sans enseignant dans la classe",
    inRollback(async () => {
      const { classroom, register } = await signupSetup()
      const client = visitor()
      const { status, json } = await register({}, client)
      expect([status, json]).toEqual([200, WELCOMED])
      const user = await userOf()
      expect(user).toMatchObject({ role: "student", team_role: null, last_name: "KOUASSI", first_name: "Aya Marie", gender: "female" })
      const [membership] = await membershipsOf(user?.id ?? 0)
      expect(membership).toMatchObject({ classroom_id: classroom.id, primary: true, left_at: null, joined_via: "standard" })
      expect(await countSessions(user?.id)).toBe(1)
      expect(client.cookies.has("session_token")).toBe(true)
      expect((await client.get<SignupReply>(SIGNUP)).json.redirect).toBe("/students")
    }),
  )

  it(
    "IL-20 : le nom gardé comme tapé, les espaces réduits ; un rôle ajouté à la main est ignoré",
    inRollback(async () => {
      const { register } = await signupSetup()
      await register({ last_name: "KONÉ  OUATTARA", first_name: "Awa", role: "team", team_role: "admin" })
      expect(await userOf()).toMatchObject({ last_name: "KONÉ OUATTARA", first_name: "Awa", role: "student", team_role: null })
    }),
  )

  it(
    "la voie : le lien l'emporte sur la classe envoyée, le code aussi ; un lien mort retombe sur la classe choisie",
    inRollback(async () => {
      const { classroom, open, register } = await signupSetup()
      const other = await open("3e 3")
      const { link_token, join_code } = classroom
      const cases: [string, Record<string, unknown>, [number, string]][] = [
        ["0701020301", { link_token, classroom_public_id: other.public_id }, [classroom.id, "link"]],
        ["0701020302", { join_code: join_code.toUpperCase(), classroom_public_id: other.public_id }, [classroom.id, "code"]],
        [
          "0701020303",
          { join_code, classroom_public_id: null, drena_public_id: null, school_public_id: null, level_slug: null },
          [classroom.id, "code"],
        ],
        ["0701020304", { link_token: "cccccccccccc" }, [classroom.id, "standard"]],
      ]
      for (const [contact, sent, expected] of cases) {
        expect((await register({ contact, ...sent })).json, contact).toEqual(WELCOMED)
        expect(await joined(contact), contact).toEqual([expected])
      }
    }),
  )

  it(
    "après l'entrée, numéro et code viennent d'elle, jamais de l'envoi ; sans entrée, retour à l'entrée",
    inRollback(async () => {
      const { register } = await signupSetup()
      const sent = { entry_mode: "1", contact: "0909090909", pin: "1357", pin_confirmation: "0000" }
      expect((await register(sent)).json).toEqual({
        redirect: "/student",
        flash: { kind: "alert", message: "Ton entrée a expiré. Tape de nouveau ton numéro et ton code secret." },
      })
      expect((await register(sent, await enterAsNew(visitor()))).json).toEqual(WELCOMED)
      expect([await userOf("0909090909"), (await userOf())?.contact]).toEqual([undefined, NEW_CONTACT])
    }),
  )

  it(
    "CA-7 : un numéro pris entre l'entrée et l'inscription est refusé, sans second compte",
    inRollback(async () => {
      const { register } = await signupSetup()
      const client = await enterAsNew(visitor())
      const taken = await create("users", { role: "student", contact: NEW_CONTACT })
      const { status, json } = await register({ entry_mode: "1" }, client)
      expect([status, json.isEntry, json.errors]).toEqual([422, true, { contact: ["Ce numéro est déjà utilisé."] }])
      const accounts = await db().selectFrom("users").select("id").where("contact", "=", NEW_CONTACT).execute()
      expect(accounts).toEqual([{ id: taken.id }])
    }),
  )

  it(
    "CA-11 : une entrée de plus de 30 minutes est oubliée ; son formulaire renvoie à l'entrée sans rien créer",
    inRollback(async () => {
      const { register } = await signupSetup()
      const client = await enterAsNew(visitor())
      travel(29 * MINUTE)
      expect((await page(client)).isEntry).toBe(true)
      travel(2 * MINUTE)
      expect((await page(client)).isEntry).toBe(false)
      expect((await register({ entry_mode: "1" }, client)).json.redirect).toBe("/student")
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "un ancien onglet en trois étapes garde ce qui est posté et oublie l'entrée",
    inRollback(async () => {
      const { register } = await signupSetup()
      const client = await enterAsNew(visitor())
      const refused = await register({ contact: "0709090909", pin: "1357", pin_confirmation: "0000" }, client)
      expect(refused.json).toMatchObject({ isEntry: false, values: { contact: "0709090909" } })
      expect((await page(client)).isEntry).toBe(false)
      await register({ contact: "0709090909", pin: "1357", pin_confirmation: "1357" }, client)
      expect([(await userOf("0709090909"))?.role, await userOf()]).toEqual(["student", undefined])
    }),
  )
})

describe("les refus", () => {
  it(
    "chaque champ a son message ; rien n'est créé",
    inRollback(async () => {
      const { register } = await signupSetup()
      const cases: [Record<string, unknown>, Record<string, string>][] = [
        [{ gender: "" }, { gender: "gender.inclusion" }],
        [{ contact: "070102030" }, { contact: "contact.invalid" }],
        [{ first_name: " " }, { first_name: "first_name.blank" }],
        [{ last_name: "Kouassi", first_name: "Aya 2" }, { first_name: "first_name.invalid" }],
        [{ classroom_public_id: "" }, { classroom_public_id: "classroom_public_id.blank" }],
        [
          { last_name: "", pin_confirmation: "1357" },
          { last_name: "last_name.blank", pin_confirmation: "pin_confirmation.confirmation" },
        ],
      ]
      for (const [index, [sent, expected]] of cases.entries()) {
        const { status, json } = await register(sent, visitor(), fromIp(`41.0.0.${index}`))
        const errors = Object.fromEntries(Object.entries(expected).map(([name, key]) => [name, [message(key)]]))
        expect([status, json.errors]).toEqual([422, errors])
      }
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "la saisie et les quatre choix restent, le numéro comme tapé, jamais les codes secrets",
    inRollback(async () => {
      const { school, level, classroom, register } = await signupSetup()
      const { json, text } = await register({ contact: "+225 07 01 02 03 04", pin_confirmation: "1357" })
      expect(json.values).toEqual({ last_name: "KOUASSI", first_name: "Aya Marie", gender: "female", contact: "+225 07 01 02 03 04" })
      expect(json.picker).toMatchObject({
        search: { chosen: { publicId: school.public_id } },
        levelSlug: level.slug,
        classroomPublicId: classroom.public_id,
      })
      for (const secret of ["4821", "1357"]) expect(text).not.toContain(secret)
    }),
  )

  it(
    "IL-19 : un numéro pris se dit sans nommer le rôle ; aucune adhésion, aucune attribution, le lien garde ses étiquettes",
    inRollback(async () => {
      const { classroom, register } = await signupSetup()
      await create("users", { role: "teacher", contact: NEW_CONTACT })
      const token = classroom.link_token
      const { status, json } = await register({ link_token: token, arrival_source: "qr", invite_code: "k7m4q2zx" })
      expect([status, json.errors]).toEqual([422, { contact: ["Ce numéro est déjà utilisé."] }])
      expect([json.link, json.recap, json.picker]).toEqual([{ token, arrivalSource: "qr", inviteCode: "k7m4q2zx" }, RECAP, null])
      expect(await db().selectFrom("classroom_students").select("id").execute()).toEqual([])
      expect(await db().selectFrom("signup_attributions").select("id").execute()).toEqual([])
    }),
  )

  it(
    "IL-07 : classe archivée, d'un autre niveau, d'un autre établissement, ou d'un établissement non actif",
    inRollback(async () => {
      const { drena, level, open, register } = await signupSetup()
      const classroomIn = async (attributes: Parameters<typeof create<"schools">>[1]) => {
        const school = await create("schools", { drena_id: drena.id, ...attributes })
        const classroom = await create("classrooms", { school_id: school.id, level_id: level.id })
        return { classroom_public_id: classroom.public_id, school_public_id: school.public_id }
      }
      const archived = await open("3e 3", { status: "archived" })
      const otherLevel = await open("6e 1", { level_id: (await create("levels")).id })
      const sent: Record<string, unknown>[] = [
        { classroom_public_id: archived.public_id },
        { classroom_public_id: otherLevel.public_id },
        { classroom_public_id: (await classroomIn({})).classroom_public_id },
        await classroomIn({ status: "draft" }),
        await classroomIn({ status: "inactive" }),
      ]
      for (const [index, choice] of sent.entries()) {
        const { status, json } = await register(choice)
        expect([status, json.errors], `cas ${index}`).toEqual([422, { classroom_public_id: [message("classroom_public_id.unavailable")] }])
      }
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "IL-05 : une classe complète est refusée en 403, avec sa raison",
    inRollback(async () => {
      const { classroom, register } = await signupSetup({ max_students: 1 })
      await enrolled(classroom.id)
      const { status, json } = await register()
      expect([status, json.errors]).toEqual([403, { base: ["Cette classe est complète."] }])
      expect(json.picker?.classroomPublicId).toBe(classroom.public_id)
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "CA-B3 : un code inconnu ou d'une classe archivée est refusé pareil, la saisie gardée ; un code juste garde le rappel de la classe",
    inRollback(async () => {
      const { classroom, open, register } = await signupSetup()
      const archived = await open("3e 3", { status: "archived" })
      const refusals = []
      for (const join_code of ["zzzzzz", archived.join_code]) {
        const { status, json } = await register({ join_code, classroom_public_id: null })
        expect([status, json.recap, json.values.last_name]).toEqual([422, null, "KOUASSI"])
        refusals.push(json.errors)
      }
      expect(Object.keys(refusals[0] ?? {})).toEqual(["join_code"])
      expect(refusals[0]).toEqual(refusals[1])
      const { json } = await register({ join_code: classroom.join_code, contact: "070102030" })
      expect([Object.keys(json.errors), json.recap, json.link]).toEqual([["contact"], RECAP, null])
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "IL-09 : après une erreur, un lien valable garde sa classe ; mort, il laisse la cascade et l'alerte",
    inRollback(async () => {
      const { classroom, register } = await signupSetup()
      const kept = await register({ link_token: classroom.link_token, pin_confirmation: "1357", drena_public_id: null })
      expect(kept.json).toMatchObject({ link: { token: classroom.link_token }, recap: RECAP, linkInvalid: false, picker: null })
      const dead = await register({ link_token: "cccccccccccc", classroom_public_id: "" })
      expect(dead.json).toMatchObject({ link: null, recap: null, linkInvalid: true })
      expect(dead.json.picker?.levels).toHaveLength(1)
      expect(dead.json.errors).toEqual({ classroom_public_id: ["Choisis ta classe."] })
    }),
  )

  it(
    "IL-18 : connecté, l'accueil à l'ouverture et 403 à l'envoi ; à l'élève, la raison",
    inRollback(async () => {
      const { classroom, register } = await signupSetup()
      const homes = { teacher: "/teachers", school_admin: "/school-admin/classrooms", team: "/teams" } as const
      for (const [role, home] of Object.entries(homes)) {
        const client = await signInAs(role as keyof typeof homes)
        expect((await page(client)).redirect, role).toBe(home)
        const { status, json } = await register({}, client)
        expect([status, json], role).toEqual([403, { error: "forbidden" }])
      }
      const client = await clientFor(await enrolled(classroom.id))
      expect((await page(client)).redirect).toBe("/students")
      const { status, json } = await register({}, client)
      expect([status, json.errors]).toEqual([403, { base: ["Tu es déjà inscrit dans une classe."] }])
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "un envoi sans aucun champ de l'inscription est mal formé",
    inRollback(async () => {
      for (const body of [{}, { school_q: "x" }, { last_name: 3 }]) expect((await visitor().post(SIGNUP, body)).status).toBe(400)
    }),
  )
})

describe("les débits, par minute et par adresse", () => {
  const LIMITED = { rateLimited: true, errors: {} }
  /** Le nombre d'envois acceptés avant le premier 429, et ce 429. */
  async function untilLimited(send: (index: number) => Promise<{ status: number; json: SignupReply }>) {
    for (let index = 0; index <= 60; index++) {
      const { status, json } = await send(index)
      if (status === 429) return { passed: index, json }
    }
    return { passed: 61, json: null }
  }

  it(
    "ADR-0085 §4.6 : le sixième envoi reçoit 429, la saisie et la classe gardées, le code jamais cherché",
    inRollback(async () => {
      const { classroom, register } = await signupSetup()
      const { passed, json } = await untilLimited((index) =>
        register({ join_code: classroom.join_code, classroom_public_id: null, contact: `070102030${index}` }),
      )
      expect(passed).toBe(5)
      expect(json).toMatchObject({ ...LIMITED, recap: null, values: { last_name: "KOUASSI" } })
      expect(await userOf("0701020305")).toBeUndefined()
      expect((await page()).stage).toBe("registration")

      const listed = await untilLimited(() => register())
      expect([listed.passed, listed.json?.picker?.classroomPublicId]).toEqual([0, classroom.public_id])
    }),
  )

  it(
    "CA-B4 : dix vérifications de code épuisent aussi l'inscription",
    inRollback(async () => {
      const { register } = await signupSetup()
      for (let index = 0; index < 10; index++) await visitor().get("/api/classroom-codes/abcdef")
      expect(await register()).toMatchObject({ status: 429, json: LIMITED })
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "ADR-0085 §4.7 : par un lien, 60 envois ; la 61e fois, 429, la classe toujours dite",
    inRollback(async () => {
      const { classroom, register } = await signupSetup({ max_students: 100 })
      const { passed, json } = await untilLimited((index) =>
        register({
          link_token: classroom.link_token,
          contact: index < 3 ? `070000000${index}` : "1",
          classroom_public_id: null,
          school_public_id: null,
        }),
      )
      expect(passed).toBe(60)
      expect(json).toMatchObject({ ...LIMITED, recap: RECAP, link: { token: classroom.link_token } })
      expect(await db().selectFrom("classroom_students").select("id").where("classroom_id", "=", classroom.id).execute()).toHaveLength(3)
    }),
  )

  it(
    "un jeton inventé envoyé avec un code garde le plafond étroit",
    inRollback(async () => {
      const { register } = await signupSetup()
      const { passed } = await untilLimited(() => register({ link_token: "abcdef012345", join_code: "zzzzzz", pin_confirmation: "1357" }))
      expect(passed).toBe(5)
    }),
  )

  it(
    "ADR-0141 §4.2 : après l'entrée, 60 envois ; 5 seulement avec un code, ou sans entry_mode",
    inRollback(async () => {
      const { register } = await signupSetup()
      const client = await enterAsNew(visitor())
      const wide = await untilLimited((index) => client.post<SignupReply>(SIGNUP, { entry_mode: "1", last_name: `KOUAME${index}` }))
      expect([wide.passed, wide.json]).toMatchObject([60, { ...LIMITED, isEntry: true }])
      const coded = await untilLimited(() => register({ entry_mode: "1", join_code: "zzzzzz", first_name: "" }, client, fromIp("41.0.0.1")))
      expect(coded.passed).toBe(5)
      const old = await untilLimited(() => register({ pin_confirmation: "0000" }, client, fromIp("41.0.0.2")))
      expect(old.passed).toBe(5)
      expect(await userOf()).toBeUndefined()
    }),
  )
})

describe("l'attribution", () => {
  type Entry = { link_token: string; join_code: string; friendCode: string }
  const ways: [string, (entry: Entry) => Record<string, unknown>, string][] = [
    ["le lien scanné", ({ link_token }) => ({ link_token, arrival_source: "qr" }), "qr"],
    ["le lien", ({ link_token }) => ({ link_token }), "teacher_link"],
    ["aucune voie", () => ({}), "cold"],
    ["le code de la classe", ({ join_code }) => ({ join_code }), "code"],
    ["un code d'ami inconnu", ({ link_token }) => ({ link_token, invite_code: "zzzzzzzz" }), "teacher_link"],
    ["un code d'ami inconnu, lien scanné", ({ link_token }) => ({ link_token, invite_code: "zzzzzzzz", arrival_source: "qr" }), "qr"],
    ["le code d'un camarade, qui est nommé", ({ link_token, friendCode }) => ({ link_token, invite_code: friendCode }), "student_invite"],
  ]
  for (const [way, sent, source] of ways)
    it(
      `${way} : l'inscription passe, la source est ${source}`,
      inRollback(async () => {
        const { classroom, register } = await signupSetup()
        const inviter = await create("users", { role: "student" })
        const code = await new InviteCodeRepository().codeFor({ studentId: inviter.id })
        if (!code.ok) throw new Error("code d'invitation refusé")
        expect((await register(sent({ ...classroom, friendCode: code.value }))).json).toEqual(WELCOMED)
        const inviter_id = source === "student_invite" ? inviter.id : null
        expect(await attributionOf()).toEqual({ source, inviter_id, classroom_id: classroom.id })
      }),
    )

  it(
    "la première campagne du visiteur est copiée sur le compte",
    inRollback(async () => {
      const { register } = await signupSetup()
      const client = knownVisitor("whatsapp", "bac_pilote")
      await page(client, "?utm_source=facebook")
      await register({}, client)
      expect(await userOf()).toMatchObject({ origin_source: "whatsapp", origin_campaign: "bac_pilote" })
    }),
  )
})
