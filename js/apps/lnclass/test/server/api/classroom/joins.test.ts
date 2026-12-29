import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { JoinModel } from "#contracts/classroom/joins.ts"
import type { StudentEntryModel } from "#contracts/identity/student-entries.ts"
import { type Client, clientFor, events, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { enter, MINUTE, travel } from "../identity/sign-in-support.ts"
import {
  enrolled,
  enterAsNew,
  type JoinReply,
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

const DEAD = "cccccccccccc"
const FULL = "Cette classe est complète."
const open = (code: string, client: Client = visitor(), search = "") => client.get<JoinReply>(`/api/c/${code}${search}`)
const join = (code: string, client: Client) => client.post<JoinReply>(`/api/c/${code}`)
const signup = (client: Client) => client.get<SignupReply>(SIGNUP)
/** Ouvre le lien avec ses paramètres, passe par l'entrée, puis revient au lien nu : les champs cachés de l'inscription. */
async function attributionAfterEntry(token: string, search = "", client = visitor()) {
  await open(token, client, search)
  await enterAsNew(client, token)
  const { json } = await open(token, client)
  return json.stage === "registration" ? json.link : null
}

describe("le visiteur", () => {
  it(
    "IL-08 : d'abord l'entrée, la classe au-dessus ; puis l'inscription, la classe déjà choisie, sans rien d'autre de la classe",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      const token = classroom.link_token
      const client = visitor()
      const names = { classroomName: "3e 2", schoolName: "Lycée Moderne de Cocody" }
      const entry: StudentEntryModel = { stage: "contact", contact: null, known: null, linkToken: token, preview: names, errors: {} }
      expect((await open(token.toUpperCase(), client)).json).toEqual(entry)

      await enterAsNew(client, token)
      expect((await open(token, client)).json).toEqual({
        stage: "registration",
        isEntry: true,
        linkInvalid: false,
        rateLimited: false,
        link: { token, arrivalSource: null, inviteCode: null },
        recap: names,
        values: { last_name: null, first_name: null, gender: null, contact: null },
        picker: null,
        errors: {},
      })
    }),
  )

  it(
    "un numéro inconnu qui rouvre le lien retrouve « Nouveau sur Lnclass » et son numéro",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      const client = visitor()
      await enter(client, { contact: "0101020304", link_token: classroom.link_token })
      expect((await open(classroom.link_token, client)).json).toMatchObject({ stage: "new_account", contact: "0101020304" })
    }),
  )

  it(
    "IL-09 : ancien code, jeton inconnu, classe archivée, établissement fermé : la voie standard et l'alerte, une seule fois",
    inRollback(async () => {
      const { open: classroomOf } = await signupSetup()
      const archived = await classroomOf("3e 3", { status: "archived" })
      const closed = await create("classrooms", { school_id: (await create("schools", { status: "inactive" })).id })
      for (const code of ["kfm37", "KFM37", "zzz99", DEAD, archived.link_token, closed.link_token]) {
        const client = visitor()
        expect((await open(code, client)).json, code).toEqual({ redirect: "/student-signup" })
        expect((await signup(client)).json, code).toMatchObject({ linkInvalid: true, recap: null, link: null })
        expect((await signup(client)).json.linkInvalid, code).toBe(false)
      }
      expect((await join("kfm37", visitor())).json).toEqual({ redirect: "/student-signup" })
    }),
  )

  it(
    "IL-05 : une classe complète se dit, sans formulaire",
    inRollback(async () => {
      const { classroom } = await signupSetup({ max_students: 1 })
      await enrolled(classroom.id)
      const { json } = await open(classroom.link_token)
      expect(json).toMatchObject({ stage: "join", isStudent: false, preview: { classroomName: "3e 2", levelName: "3ème", full: true } })
    }),
  )

  it(
    "un envoi le ramène à la page du lien, aucun compte",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      expect((await join(classroom.link_token.toUpperCase(), visitor())).json).toEqual({ redirect: `/c/${classroom.link_token}` })
      expect(await userOf()).toBeUndefined()
    }),
  )

  it(
    "ADR-0085 §4.7 : 60 ouvertures par minute et par adresse, bons et mauvais liens ensemble ; la 61e, 429 sans la classe",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      for (let index = 0; index < 60; index++) expect((await open(index % 2 ? DEAD : classroom.link_token)).status).toBe(200)
      const { status, json, text } = await open(classroom.link_token)
      expect(status).toBe(429)
      expect(json).toEqual({
        stage: "join",
        isStudent: false,
        linkToken: null,
        preview: null,
        errors: { base: ["Trop de tentatives en une minute. Patientez un instant, puis réessayez."] },
      } satisfies JoinModel)
      expect(text).not.toContain("3e 2")
    }),
  )

  it(
    "ouvrir le lien écrit l'invitation, sans son jeton, et le début de l'inscription ; un connecté n'écrit rien",
    inRollback(async () => {
      const { classroom, open: classroomOf } = await signupSetup()
      const client = knownVisitor()
      const [qr, invited] = [await classroomOf("3e 3"), await classroomOf("3e 4")]
      await open(classroom.link_token, client)
      await open(qr.link_token, client, "?s=qr")
      await open(invited.link_token, client, "?s=qr&i=k7m4q2zx")
      const opened = await events("invite_opened")
      expect(opened.map(({ properties }) => properties)).toEqual([{ kind: "class_link" }, { kind: "qr" }, { kind: "student_code" }])
      expect(JSON.stringify(opened)).not.toContain(classroom.link_token)
      expect((await events("signup_started")).map(({ properties }) => properties)).toEqual([{ source: "whatsapp", flow: "class_link" }])

      await open(classroom.link_token, await signInAs("student"))
      expect(await events("invite_opened")).toHaveLength(3)
    }),
  )
})

describe("l'attribution", () => {
  it(
    "?s=qr et ?i= survivent à l'entrée ; toute autre valeur et un lien nu ne laissent rien",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      const token = classroom.link_token
      const link = (arrivalSource: string | null, inviteCode: string | null) => ({ token, arrivalSource, inviteCode })
      expect(await attributionAfterEntry(token, "?s=qr&i=K7M4Q2ZX")).toEqual(link("qr", "k7m4q2zx"))
      expect(await attributionAfterEntry(token, "?s=whatsapp&i=nope")).toEqual(link(null, null))
      expect(await attributionAfterEntry(token, "?s=qr&s=whatsapp&i=nope&i=K7M4Q2ZX")).toEqual(link(null, "k7m4q2zx"))
      expect(await attributionAfterEntry(token)).toEqual(link(null, null))
    }),
  )

  it(
    "oubliée après 30 minutes, même si l'entrée est plus récente, et gardée pour ce seul lien",
    inRollback(async () => {
      const { classroom, open: classroomOf } = await signupSetup()
      const client = visitor()
      await open(classroom.link_token, client, "?s=qr")
      travel(20 * MINUTE)
      await enterAsNew(client, classroom.link_token)
      expect((await open(classroom.link_token, client)).json).toMatchObject({ link: { arrivalSource: "qr" } })
      expect((await open((await classroomOf("3e 3")).link_token, client)).json).toMatchObject({ link: { arrivalSource: null } })
      travel(15 * MINUTE)
      expect((await open(classroom.link_token, client)).json).toMatchObject({ stage: "registration", link: { arrivalSource: null } })
    }),
  )
})

describe("les autres rôles", () => {
  it(
    "enseignant, direction, équipe : 403, la classe n'est pas nommée, même avant le second facteur",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      const clients = [
        await signInAs("teacher"),
        await signInAs("school_admin"),
        await signInAs("team"),
        await signInAs("team", {}, { isVerified: false }),
      ]
      for (const client of clients)
        for (const reply of [await open(classroom.link_token, client), await join(classroom.link_token, client)]) {
          expect(reply.status, client.user.role).toBe(403)
          expect(reply.text).not.toContain("3e 2")
        }
    }),
  )
})

describe("l'élève", () => {
  it(
    "sans classe active : la carte et un bouton, puis la classe, par la voie du lien ; l'ancienne se ferme",
    inRollback(async () => {
      const { classroom, open: classroomOf } = await signupSetup()
      const archived = await classroomOf("3e 9", { status: "archived" })
      const student = await enrolled(archived.id)
      const client = await clientFor(student)
      const { json } = await open(classroom.link_token, client)
      expect(json).toEqual({
        stage: "join",
        isStudent: true,
        linkToken: classroom.link_token,
        preview: { classroomName: "3e 2", schoolName: "Lycée Moderne de Cocody", levelName: "3ème", full: false, archived: false },
        errors: {},
      })
      expect((await join(classroom.link_token, client)).json).toEqual(WELCOMED)
      const memberships = await membershipsOf(student.id)
      expect(memberships.map((row) => [row.classroom_id, row.joined_via, row.left_at === null])).toEqual([
        [archived.id, "standard", false],
        [classroom.id, "link", true],
      ])
    }),
  )

  it(
    "ADR-0088 : le lien d'une classe archivée s'affiche à l'élève sans classe, qui choisit la sienne",
    inRollback(async () => {
      const { classroom } = await signupSetup({ status: "archived" })
      expect((await open(classroom.link_token, await signInAs("student"))).json).toMatchObject({
        stage: "join",
        preview: { archived: true },
      })
    }),
  )

  it(
    "UDR-0102 : le lien d'une autre classe mène à la confirmation, rien n'est écrit ; sa classe, un lien mort ou archivé, à l'accueil",
    inRollback(async () => {
      const { classroom, open: classroomOf } = await signupSetup()
      const [current, archived] = [await classroomOf("3e 4"), await classroomOf("3e 9", { status: "archived" })]
      const student = await enrolled(current.id)
      const client = await clientFor(student)
      const redirect = `/students/classroom/change/confirm?link_token=${classroom.link_token}`
      expect((await open(classroom.link_token.toUpperCase(), client)).json).toEqual({ redirect })
      for (const code of [current.link_token, archived.link_token, DEAD, "kfm37"])
        expect((await open(code, client)).json, code).toEqual({ redirect: "/students" })
      expect((await membershipsOf(student.id)).map((row) => [row.classroom_id, row.left_at])).toEqual([[current.id, null]])
    }),
  )

  it(
    "IL-18 : déjà dans une classe, son envoi est refusé en 403, sur la page du lien",
    inRollback(async () => {
      const { classroom, open: classroomOf } = await signupSetup()
      const student = await enrolled((await classroomOf("3e 4")).id)
      const { status, json } = await join(classroom.link_token, await clientFor(student))
      expect(status).toBe(403)
      expect(json).toMatchObject({
        stage: "join",
        preview: { classroomName: "3e 2" },
        errors: { base: ["Tu es déjà inscrit dans une classe."] },
      })
      expect(await membershipsOf(student.id)).toHaveLength(1)
    }),
  )

  it(
    "IL-16 : retiré de la classe, il la rejoint par son lien ; la même adhésion rouvre",
    inRollback(async () => {
      const { classroom } = await signupSetup()
      const before = new Date(Date.now() - 2 * 86_400_000)
      const removed_by_id = (await create("users")).id
      const student = await enrolled(classroom.id, { joined_at: before, left_at: before, removed_at: before, removed_by_id })
      expect((await join(classroom.link_token, await clientFor(student))).json).toEqual(WELCOMED)
      const [membership, ...others] = await membershipsOf(student.id)
      expect(others).toEqual([])
      expect(membership).toMatchObject({ joined_via: "link", left_at: null, removed_at: null, removed_by_id: null })
      expect(membership?.joined_at.getTime()).toBeGreaterThan(before.getTime() + 86_400_000)
    }),
  )

  it(
    "une classe complète est refusée avec sa raison, rien n'est écrit",
    inRollback(async () => {
      const { classroom } = await signupSetup({ max_students: 1 })
      await enrolled(classroom.id)
      const client = await signInAs("student")
      expect((await open(classroom.link_token, client)).json).toMatchObject({ isStudent: true, preview: { full: true } })
      const { status, json } = await join(classroom.link_token, client)
      expect([status, json.errors]).toEqual([403, { base: [FULL] }])
      expect(await membershipsOf(client.user.id)).toEqual([])
    }),
  )

  it(
    "le lien d'une classe archivée, envoyé : 403 sans adhésion ni message, la page propose « Choisis ta classe »",
    inRollback(async () => {
      const { classroom } = await signupSetup({ status: "archived" })
      const client = await signInAs("student")
      const { status, json } = await join(classroom.link_token, client)
      expect([status, json.errors]).toEqual([403, {}])
      expect(json).toMatchObject({ preview: { archived: true } })
      expect(await membershipsOf(client.user.id)).toEqual([])
    }),
  )

  it(
    "un lien mort, ouvert ou envoyé, mène à « Choisis ta classe »",
    inRollback(async () => {
      const client = await signInAs("student")
      for (const reply of [await open(DEAD, client), await join(DEAD, client)])
        expect(reply.json).toEqual({ redirect: "/students/classroom/new" })
    }),
  )
})

it(
  "un lien changé après l'entrée ne tourne pas en rond : la voie standard s'ouvre, l'entrée et l'alerte gardées",
  inRollback(async () => {
    const { classroom } = await signupSetup()
    const client = await enterAsNew(visitor(), classroom.link_token)
    expect((await signup(client)).json).toEqual({ redirect: `/c/${classroom.link_token}` })
    await changeLink(classroom.id)
    expect((await open(classroom.link_token, client)).json).toEqual({ redirect: "/student-signup" })
    expect((await signup(client)).json).toMatchObject({ stage: "registration", isEntry: true, linkInvalid: true })
    expect(await userOf(NEW_CONTACT)).toBeUndefined()
  }),
)

async function changeLink(id: number): Promise<void> {
  await db().updateTable("classrooms").set({ link_token: "ffffffffffff" }).where("id", "=", id).execute()
}
