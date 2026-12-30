import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import type { StudentClassroomChoiceModel } from "#contracts/classroom/student-classroom-choices.ts"
import { keepLinkInvalid, LINK_RATE_LIMIT } from "#server/api/classroom/class-picker.ts"
import studentClassroomChoices from "#server/api/classroom/student-classroom-choices.routes.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { isWithin } from "#server/http/rate-limit.ts"
import { clientFor, events, expectRights, signInAs, testApp, type UserRow, withDatabase } from "../../../support/index.ts"

withDatabase()
/** Un lien de classe mort, tel que le lien public le laisse derrière lui. */
const deadLink = (router: Router): void => {
  router.get("/api/test/dead-link", roles("student"), (c) => {
    keepLinkInvalid(c)
    return c.json({})
  })
}
testApp([studentClassroomChoices, deadLink])

const PAGE = "/api/students/classroom/new"
const SEND = "/api/students/classroom"
const REMOVED = "Tu ne peux pas rejoindre cette classe. Demande son lien à ton enseignant."
const FULL = "Cette classe est complète."
const UNKNOWN_CODE = "Ce code ne correspond à aucune classe. Vérifie-le avec ton enseignant."
const WELCOMED = { redirect: "/students", flash: { kind: "notice", message: "Bienvenue dans ta classe !" } }
type Page = StudentClassroomChoiceModel

/** Une élève retirée hier de 3e 2 ; 3e 3, au même niveau, est ouverte. */
async function setup() {
  const drena = await create("drenas", { name: "Abidjan 1" })
  const school = await create("schools", { drena_id: drena.id, name: "Lycée Moderne de Cocody" })
  const level = await create("levels", { name: "3ème" })
  const classroom = (name: string, attributes = {}) =>
    create("classrooms", { school_id: school.id, level_id: level.id, name, ...attributes })
  const [removedFrom, other] = [await classroom("3e 2"), await classroom("3e 3")]
  const student = await create("users", { role: "student" })
  await join(student, removedFrom.id, { left_at: new Date(), removed_at: new Date(), removed_by_id: (await create("users")).id })
  const params = (chosen: { public_id: string } | null = other) => ({
    drena_public_id: drena.public_id,
    school_public_id: school.public_id,
    level_slug: level.slug,
    ...(chosen && { classroom_public_id: chosen.public_id }),
  })
  return { drena, school, level, classroom, removedFrom, other, student, params, client: await clientFor(student) }
}
const join = (student: Pick<UserRow, "id">, classroom_id: number, attributes = {}) =>
  create("classroom_students", { classroom_id, student_id: student.id, primary: true, joined_via: "standard", ...attributes })
const openMemberships = async (student: Pick<UserRow, "id">) => {
  const rows = await db()
    .selectFrom("classroom_students")
    .select(["classroom_id", "joined_via"])
    .where("student_id", "=", student.id)
    .where("left_at", "is", null)
    .execute()
  return rows.map((row) => [row.classroom_id, row.joined_via])
}
const query = (fields: Record<string, string>, more: Record<string, string> = {}) =>
  `${PAGE}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [`student_classroom_choice[${k}]`, v])), ...more })}`

describe("la page", () => {
  it(
    "l'établissement de la dernière classe déjà choisi, ses niveaux listés, rien d'autre",
    inRollback(async () => {
      const { client, school, level } = await setup()
      const { status, json } = await client.get(PAGE)
      const chosen = { publicId: school.public_id, name: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" }
      expect(status).toBe(200)
      expect(json).toEqual({
        linkInvalid: false,
        joinCode: null,
        picker: {
          search: { chosen, result: null, term: null },
          levels: [{ slug: level.slug, name: "3ème" }],
          levelSlug: null,
          classrooms: null,
          classroomPublicId: null,
        },
      })
    }),
  )

  it(
    "sans JavaScript, les choix envoyés en GET listent l'étape suivante ; une autre recherche les retire",
    inRollback(async () => {
      const { client, level, params } = await setup()
      const listed = (await client.get<Page>(query(params(null)))).json.picker
      expect([listed.levelSlug, listed.classrooms?.map(({ name }) => name)]).toEqual([level.slug, ["3e 2", "3e 3"]])

      const { search, levels } = (await client.get<Page>(query(params(null), { school_q: " plateau " }))).json.picker
      expect(search).toEqual({ chosen: null, result: { rows: [], more: false }, term: "plateau" })
      expect(levels).toBeNull()
    }),
  )

  it(
    "un texte à la place des choix est ignoré ; la DRENA envoyée aussi ; un établissement fermé ne liste rien",
    inRollback(async () => {
      const { client, school, level } = await setup()
      expect((await client.get<Page>(`${PAGE}?student_classroom_choice=x`)).json.picker.levels).toHaveLength(1)

      const other = await create("drenas", { name: "Bouaké" })
      const sent = { drena_public_id: other.public_id, school_public_id: school.public_id }
      const { search, levels } = (await client.get<Page>(query(sent))).json.picker
      expect([search.chosen?.drenaName, levels?.length]).toEqual(["Abidjan 1", 1])

      await db().updateTable("schools").set({ status: "inactive" }).where("id", "=", school.id).execute()
      const closed = (await client.get<Page>(query({ school_public_id: school.public_id, level_slug: level.slug }))).json.picker
      expect([closed.search.chosen, closed.levels, closed.classrooms]).toEqual([null, null, null])
    }),
  )

  it(
    "l'élève qui n'a jamais eu de classe part de la recherche vide",
    inRollback(async () => {
      const { search, levels, classrooms } = (await (await signInAs("student")).get<Page>(PAGE)).json.picker
      expect([search, levels, classrooms]).toEqual([{ chosen: null, result: null, term: null }, null, null])
    }),
  )

  it(
    "l'élève qui arrive d'un lien mort en est averti une seule fois",
    inRollback(async () => {
      const { client } = await setup()
      await client.get("/api/test/dead-link")
      expect((await client.get<Page>(PAGE)).json.linkInvalid).toBe(true)
      expect((await client.get<Page>(PAGE)).json.linkInvalid).toBe(false)
    }),
  )

  it(
    "l'élève d'une classe active est renvoyé à l'accueil ; son envoi est refusé avec la raison",
    inRollback(async () => {
      const { other, removedFrom, params } = await setup()
      const student = await signInAs("student")
      await join(student.user, other.id)
      expect((await student.get(PAGE)).json).toEqual({ redirect: "/students" })
      const { status, json } = await student.post<Page>(SEND, params(removedFrom))
      expect([status, json.errors]).toEqual([403, { base: ["Tu es déjà inscrit dans une classe."] }])
      expect((await student.post(SEND, { join_code: removedFrom.join_code })).status).toBe(403)
      expect(await openMemberships(student.user)).toEqual([[other.id, "standard"]])
    }),
  )
})

describe("l'envoi par la cascade", () => {
  it(
    "la classe devient la principale, voie « standard » ; accueil, message de bienvenue, événement",
    inRollback(async () => {
      const { client, other, student, params } = await setup()
      const { status, json } = await client.post(SEND, params())
      expect([status, json]).toEqual([200, WELCOMED])
      expect(await openMemberships(student)).toEqual([[other.id, "standard"]])
      expect((await events("classroom_joined")).map((event) => event.user_id)).toEqual([student.id])
    }),
  )

  it(
    "la classe dont l'élève a été retiré est refusée en 403, choix gardés",
    inRollback(async () => {
      const { client, removedFrom, student, params } = await setup()
      const { status, json } = await client.post<Page>(SEND, params(removedFrom))
      expect([status, json.errors]).toEqual([403, { base: [REMOVED] }])
      expect(json.picker.classroomPublicId).toBe(removedFrom.public_id)
      expect(await openMemberships(student)).toEqual([])
    }),
  )

  it(
    "revenu par le lien puis retiré de nouveau, la liste le refuse encore",
    inRollback(async () => {
      const { client, removedFrom, student, params } = await setup()
      const update = (values: { left_at: Date | null; removed_at: Date | null; removed_by_id: number | null; joined_via?: string }) =>
        db().updateTable("classroom_students").set(values).where("student_id", "=", student.id).execute()
      await update({ left_at: null, removed_at: null, removed_by_id: null, joined_via: "link" })
      expect(await openMemberships(student)).toEqual([[removedFrom.id, "link"]])
      await update({ left_at: new Date(), removed_at: new Date(), removed_by_id: (await create("users")).id })
      expect((await client.post(SEND, params(removedFrom))).status).toBe(403)
      expect(await openMemberships(student)).toEqual([])
    }),
  )

  it(
    "l'élève d'une classe archivée en choisit une autre sans nouveau compte ; l'ancienne se ferme",
    inRollback(async () => {
      const { classroom, other, school, params } = await setup()
      const archived = await classroom("3e 1", { status: "archived" })
      const student = await signInAs("student")
      const old = await join(student.user, archived.id)
      expect((await student.get<Page>(PAGE)).json.picker.search.chosen?.publicId).toBe(school.public_id)
      expect((await student.post(SEND, params())).json).toEqual(WELCOMED)
      expect(await openMemberships(student.user)).toEqual([[other.id, "standard"]])
      const { left_at } = await db().selectFrom("classroom_students").select("left_at").where("id", "=", old.id).executeTakeFirstOrThrow()
      expect(left_at).not.toBeNull()
    }),
  )

  it(
    "une classe hors de la cascade, ou aucune : 422 sous la classe, choix gardés",
    inRollback(async () => {
      const { client, classroom, level, student, params } = await setup()
      const archived = await classroom("3e 9", { status: "archived" })
      for (const [chosen, message] of [
        [archived, "Cette classe n'est pas disponible. Choisis-en une dans la liste."],
        [null, "Choisis ta classe."],
      ] as const) {
        const { status, json } = await client.post<Page>(SEND, params(chosen))
        expect([status, json.errors]).toEqual([422, { classroom_public_id: [message] }])
        expect(json.picker.levelSlug).toBe(level.slug)
      }
      expect(await openMemberships(student)).toEqual([])
    }),
  )

  it(
    "une classe complète est refusée en 403 avec sa raison, par la liste comme par le code",
    inRollback(async () => {
      const { client, classroom, student, params } = await setup()
      const full = await classroom("3e 4", { max_students: 1 })
      await join(await create("users"), full.id)
      for (const body of [params(full), { join_code: full.join_code }]) {
        const { status, json } = await client.post<Page>(SEND, body)
        expect([status, json.errors]).toEqual([403, { base: [FULL] }])
      }
      expect(await openMemberships(student)).toEqual([])
    }),
  )

  it(
    "un envoi sans aucun champ connu est une mauvaise demande",
    inRollback(async () => {
      const { client } = await setup()
      expect((await client.post(SEND, { school_q: "paix" })).status).toBe(400)
    }),
  )
})

describe("l'envoi par le code", () => {
  it(
    "un code tapé avec une espace et des majuscules suffit ; la cascade envoyée avec lui est ignorée",
    inRollback(async () => {
      const { client, other, removedFrom, student } = await setup()
      const typed = `${other.join_code.slice(0, 3).toUpperCase()} ${other.join_code.slice(3)}`
      const body = { join_code: typed, classroom_public_id: removedFrom.public_id, school_public_id: "autre" }
      expect((await client.post(SEND, body)).json).toEqual(WELCOMED)
      expect(await openMemberships(student)).toEqual([[other.id, "code"]])
    }),
  )

  it(
    "code inconnu, mal formé ou d'une classe archivée : le même refus, le code rendu à son champ ; la liste marche encore",
    inRollback(async () => {
      const { client, classroom, other, student, params } = await setup()
      const archived = await classroom("3e 9", { status: "archived" })
      for (const code of ["zzzzzz", "kfm37", archived.join_code]) {
        const { status, json } = await client.post<Page>(SEND, { join_code: code })
        expect([status, json.errors, json.joinCode], code).toEqual([422, { join_code: [UNKNOWN_CODE] }, code])
        expect(json.picker.levels, code).toBeNull()
      }
      expect(await openMemberships(student)).toEqual([])
      await client.post(SEND, params())
      expect(await openMemberships(student)).toEqual([[other.id, "standard"]])
    }),
  )

  it(
    "le code de la classe dont l'élève a été retiré : 403, seul le lien le fait revenir",
    inRollback(async () => {
      const { client, removedFrom, student } = await setup()
      const { status, json } = await client.post<Page>(SEND, { join_code: removedFrom.join_code })
      expect([status, json.errors]).toEqual([403, { base: [REMOVED] }])
      expect(await openMemberships(student)).toEqual([])
    }),
  )

  it(
    "deviner des codes : la 11e demande de la minute reçoit 429, au compteur commun du lien et de la vérification",
    inRollback(async () => {
      const { client, other, student } = await setup()
      const ip = "203.0.113.7"
      for (let i = 0; i < 5; i++) await isWithin(LINK_RATE_LIMIT, ip)
      for (let i = 0; i < 5; i++)
        expect((await client.post(SEND, { join_code: "zzzzzz" }, { headers: { "X-Forwarded-For": ip } })).status).toBe(422)
      const { status, json } = await client.post<Page>(SEND, { join_code: other.join_code }, { headers: { "X-Forwarded-For": ip } })
      expect([status, json.errors]).toEqual([429, { base: ["Trop de tentatives en une minute. Patientez un instant, puis réessayez."] }])
      expect(json.picker.levels).toBeNull()
      expect(await openMemberships(student)).toEqual([])
    }),
  )
})

it(
  "réservé aux élèves",
  inRollback(async () => {
    const { params } = await setup()
    const refused = { visitor: 401, teacher: 403, school_admin: 403, team: 403 }
    await expectRights(`GET ${PAGE}`, { ...refused, student: 200 })
    await expectRights(`POST ${SEND}`, refused, { body: params() })
  }),
)
