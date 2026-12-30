import { inRollback } from "@lnclass/db/testing"
import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { DirectionClassroomModel, DirectionClassroomsModel, DirectionHomeModel } from "#contracts/school-admin/classrooms.ts"
import routes from "#server/api/school-admin/classrooms.routes.ts"
import { type ErrorSubscriber, errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { DirectionHomeQuery } from "#server/infrastructure/school/queries/direction-home-query.ts"
import { gap } from "../../../assessment/queries/support.ts"
import { message, teamMember } from "../../../communication/queries/support.ts"
import * as support from "../../../school/queries/support.ts"
import {
  assignment,
  create,
  daysAgo,
  done,
  handIn,
  hoursAgo,
  type Id,
  join,
  level,
  material,
  medal,
  remediation,
  school,
  student,
  update,
} from "../../../school/queries/support.ts"
import { clientFor, testApp, withDatabase } from "../../../support/index.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)
afterEach(() => vi.restoreAllMocks())

const PATH = "/api/school-admin/classrooms"
type Room = Awaited<ReturnType<typeof support.classroom>>
type Position = Parameters<typeof direction>[1]

/** Un lycée, une classe de 2nde, et un autre lycée dont rien ne doit paraître. */
async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const seconde = await level("2nde", 5)
  const room = (name: string, on: Id = seconde, attributes: Parameters<typeof support.classroom>[0] = {}) =>
    support.classroom({ school_id: here.id, level_id: on.id, name, ...attributes })
  const klass = await room("2nde C 1")
  const elsewhere = await school({ name: "Lycée Classique d'Abidjan" })
  const other = await room("Tle D 9", seconde, { school_id: elsewhere.id })
  await student({ classroom: other, first_name: "Intrus", last_name: "Ailleurs" })

  const teacher = (first_name: string, attributes: Parameters<typeof support.teacher>[0] = {}) =>
    support.teacher({ school: here, first_name, last_name: "Test", materials: [], ...attributes })
  const teacherWithClass = async (first_name: string, attributes: Parameters<typeof support.teacher>[0] = {}) =>
    teacher(first_name, { classrooms: [await room(`Classe ${first_name}`)], ...attributes })
  /** Des élèves ; le n-ième rend les handed[n] premiers des devoirs donnés cette semaine. */
  const fill = async (on: Room, students: number, assignments: number, handed: number[] = []) => {
    const by = await teacher("Yao", { classrooms: [on] })
    const given = []
    for (let index = 0; index < assignments; index++) given.push(await assignment(on, { assigned_by_id: by.id }))
    const present = []
    for (let index = 0; index < students; index++) {
      const one = await student({ classroom: on })
      for (const each of given.slice(0, handed[index] ?? 0)) await handIn(one, each, 50)
      present.push(one)
    }
    return present
  }
  /** L'accueil ; ses chiffres restent 5 minutes en cache : une seule lecture par test. */
  const read = async (position?: Position) => (await (await direction(here, position)).get<DirectionClassroomsModel>(PATH)).json
  const home = async (position?: Position): Promise<DirectionHomeModel> => {
    const { home } = await read(position)
    if (!home) throw new Error("accueil sans chiffres")
    return home
  }
  const detail = async (query = "", of: { public_id: string } = klass, position?: Position) =>
    (await direction(here, position)).get<DirectionClassroomModel>(`${PATH}/${of.public_id}${query}`)
  return { here, elsewhere, seconde, room, klass, other, teacher, teacherWithClass, fill, read, home, detail }
}
/** Un devoir donné : l'événement du journal en fait l'adoption. */
const give = (teacher: Id, days: number, { id }: Id) =>
  create("analytics_events", {
    name: "assignment_created",
    user_id: teacher.id,
    role: "teacher",
    school_id: id,
    occurred_at: daysAgo(days),
    occurred_on: toCalendarDate(daysAgo(days)),
  })

describe("les droits", () => {
  it(
    "DS-11 : l'accueil et la page d'une classe, à la direction rattachée seulement",
    inRollback(async () => {
      const { klass } = await setup()
      await expectOwnSchoolOnly(`GET ${PATH}`)
      await expectOwnSchoolOnly(`GET ${PATH}/${klass.public_id}`)
    }),
  )

  it(
    "DS-10 : classe d'un autre établissement, inconnue ou archivée : 404, sans rien en dire",
    inRollback(async () => {
      const { here, room, other } = await setup()
      const archived = await room("2nde C 9", undefined, { status: "archived" })
      const admin = await direction(here)
      for (const publicId of [other.public_id, "inconnu", archived.public_id]) {
        const reply = await admin.get(`${PATH}/${publicId}`)
        expect(reply.status, publicId).toBe(404)
        expect(reply.text).not.toContain("Intrus")
      }
    }),
  )
})

describe("l'accueil", () => {
  it(
    "§3.1 : l'établissement et les 7 jours ; aucun identifiant interne ni contact",
    inRollback(async () => {
      const { here, teacherWithClass } = await setup()
      const awa = await teacherWithClass("Awa")
      const reply = await (await direction(here)).get<DirectionClassroomsModel>(PATH)
      expect(reply.status).toBe(200)
      expect(reply.json.home).toMatchObject({
        schoolName: "Lycée Moderne de Bouaké",
        from: toCalendarDate(daysAgo(6)),
        to: toCalendarDate(new Date()),
      })
      expect(Object.keys(reply.json)).toEqual(["home", "arrivals", "announcements"])
      expect(reply.text).not.toMatch(/"(id|schoolId|contact|joinedOn)":/)
      expect(reply.text).not.toContain(awa.contact ?? "sans contact")
      expect(reply.text).not.toContain(here.public_id)
    }),
  )

  it(
    "§3.2 : N sur M ont donné un devoir",
    inRollback(async () => {
      const { here, teacherWithClass, home } = await setup()
      await give(await teacherWithClass("Awa"), 1, here)
      await give(await teacherWithClass("Koffi"), 6, here)
      await teacherWithClass("Bintou")
      expect((await home()).adoption).toMatchObject({ adopted: 2, total: 3, nudges: [{ teacher: { firstName: "Bintou" } }] })
    }),
  )

  it(
    "§3.2 : inactif depuis 3 semaines, jamais, ou sans classe : exactement ce que dit la ligne",
    inRollback(async () => {
      const { here, teacher, teacherWithClass, home } = await setup()
      const awa = await teacherWithClass("Awa", { last_name: "Koné", materials: [await material("SVT")] })
      await give(awa, 21, here)
      const never = await teacherWithClass("Bintou")
      const without = await teacher("Koffi")
      const { nudges } = (await home()).adoption
      const person = { material: null, classroomsCount: 1 }
      expect(nudges).toEqual([
        {
          kind: "inactive",
          teacher: { publicId: never.public_id, firstName: "Bintou", name: "Bintou Test", ...person },
          gap: { unit: "never", count: null },
        },
        {
          kind: "inactive",
          teacher: { publicId: awa.public_id, firstName: "Awa", name: "Awa Koné", ...person, material: "SVT" },
          gap: { unit: "weeks", count: 3 },
        },
        { kind: "without_classroom", teacher: { publicId: without.public_id, firstName: "Koffi", name: "Koffi Test", material: null } },
      ])
    }),
  )

  it(
    "§3.2 : les inactifs d'abord, le plus ancien en tête, puis les sans classe",
    inRollback(async () => {
      const { here, teacher, teacherWithClass, home } = await setup()
      for (const index of [0, 1]) await give(await teacherWithClass(`Idle${index}`), 20 + index, here)
      for (const index of [0, 1]) await teacher(`Sans${index}`)
      const { nudges } = (await home()).adoption
      expect(nudges.map((nudge) => nudge.teacher.firstName)).toEqual(["Idle1", "Idle0", "Sans0", "Sans1"])
    }),
  )

  it(
    "§3.2, §3.5 : personne à relancer quand chacun a donné ; un établissement sans enseignant : 0 sur 0",
    inRollback(async () => {
      const { here, elsewhere, teacherWithClass, home } = await setup()
      await give(await teacherWithClass("Awa"), 2, here)
      expect((await home()).adoption).toEqual({ adopted: 1, total: 1, nudges: [] })
      const { json } = await (await direction(elsewhere)).get<DirectionClassroomsModel>(PATH)
      expect(json.home?.adoption).toEqual({ adopted: 0, total: 0, nudges: [] })
    }),
  )

  it(
    "§3.2 : ni l'enseignant ni les classes d'un autre établissement",
    inRollback(async () => {
      const { here, elsewhere } = await setup()
      const foreign = await support.teacher({ school: elsewhere, first_name: "Intruse", last_name: "Ailleurs" })
      await give(foreign, 30, elsewhere)
      expect((await (await direction(here)).get(PATH)).text).not.toMatch(/Intruse|Ailleurs|Lycée Classique|Tle D 9/)
    }),
  )

  it(
    "§3.3 : élèves qui ont travaillé, devoirs rendus, classes",
    inRollback(async () => {
      const { klass, fill, home } = await setup()
      await fill(klass, 3, 2, [2, 1])
      expect((await home()).figures).toEqual({
        classrooms: 1,
        studentsWorked: { done: 2, total: 3 },
        workedChange: null,
        submitted: { done: 3, total: 6 },
      })
    }),
  )

  it(
    "§3.3 : sans élève ni devoir, les totaux sont à 0",
    inRollback(async () => {
      const { home } = await setup()
      const none = { done: 0, total: 0 }
      expect((await home()).figures).toEqual({ classrooms: 1, studentsWorked: none, workedChange: null, submitted: none })
    }),
  )

  it(
    "§3.3 : l'écart d'élèves avec la semaine d'avant",
    inRollback(async () => {
      const { klass, home } = await setup()
      const students = []
      for (let index = 0; index < 4; index++) students.push(await student({ classroom: klass }))
      const exercise = await create("exercises")
      for (const one of students.slice(0, 3)) await done(one, exercise, 50, { completed_at: daysAgo(1) })
      for (const one of students.slice(0, 1)) await done(one, exercise, 50, { completed_at: daysAgo(9) })
      expect((await home()).figures).toMatchObject({ studentsWorked: { done: 3, total: 4 }, workedChange: 2 })
    }),
  )

  it(
    "§3.4 : une ligne par niveau, dans l'ordre ; seul le plus faible est signalé",
    inRollback(async () => {
      const { klass, room, fill, home } = await setup()
      await fill(await room("6ème 1", await level("6ème", 1)), 2, 1, [1, 1])
      await fill(klass, 4, 10, [2])
      expect((await home()).levels).toEqual([
        { slug: "6eme", name: "6ème", submitted: 2, expected: 2, weakest: false },
        { slug: "2nde", name: "2nde", submitted: 2, expected: 40, weakest: true },
      ])
    }),
  )

  it(
    "§3.4 : un niveau sans devoir attendu n'est pas signalé ; sans classe active, aucun niveau",
    inRollback(async () => {
      const { elsewhere, other, home } = await setup()
      expect((await home()).levels).toEqual([{ slug: "2nde", name: "2nde", submitted: 0, expected: 0, weakest: false }])
      await update("classrooms", other.id, { status: "archived", archived_at: new Date() })
      const { json } = await (await direction(elsewhere)).get<DirectionClassroomsModel>(PATH)
      expect(json.home).toMatchObject({ levels: [], alerts: [], figures: { classrooms: 0 } })
    }),
  )

  it(
    "§3.5 : une classe sans enseignant et sans devoir, avec la classe où agir",
    inRollback(async () => {
      const { klass, home } = await setup()
      await student({ classroom: klass })
      const alert = { names: ["2nde C 1"], others: 0, count: 1, lead: { publicId: klass.public_id, levelSlug: "2nde" } }
      expect((await home()).alerts).toEqual([
        { kind: "without_teacher", ...alert },
        { kind: "idle_classrooms", ...alert },
      ])
    }),
  )

  it(
    "§3.5 : la classe vide et la première des classes sans devoir",
    inRollback(async () => {
      const { klass, room, home } = await setup()
      const second = await room("2nde C 2")
      for (const one of [klass, second]) await student({ classroom: one })
      const empty = await room("2nde C 3")
      expect((await home()).alerts).toMatchObject([
        { kind: "without_teacher", count: 3 },
        { kind: "without_students", count: 1, lead: { publicId: empty.public_id } },
        { kind: "idle_classrooms", count: 2, names: ["2nde C 1", "2nde C 2"], lead: { levelSlug: "2nde" } },
      ])
    }),
  )

  it(
    "§3.5 : trois classes nommées au plus, les autres comptées",
    inRollback(async () => {
      const { room, home } = await setup()
      for (const index of [2, 3, 4, 5]) await room(`2nde C ${index}`)
      expect((await home()).alerts[0]).toMatchObject({
        kind: "without_teacher",
        names: ["2nde C 1", "2nde C 2", "2nde C 3"],
        others: 2,
        count: 5,
      })
    }),
  )

  it(
    "§3.5 : un établissement inactif alerte d'abord ; aucune alerte quand tout va",
    inRollback(async () => {
      const { elsewhere, klass, fill, home } = await setup()
      await fill(klass, 2, 1, [1])
      await update("schools", elsewhere.id, { status: "inactive" })
      expect((await home()).alerts).toEqual([])
      const { json } = await (await direction(elsewhere)).get<DirectionClassroomsModel>(PATH)
      expect(json.home?.alerts[0]).toEqual({ kind: "inactive", names: [], others: 0, count: 1, lead: null })
    }),
  )

  it(
    "§3.7 : des chiffres illisibles sont signalés ; les arrivées et les annonces restent",
    inRollback(async () => {
      const { here, read } = await setup()
      await support.direction(here, {}, { first_name: "Aya", last_name: "Koné" })
      vi.spyOn(console, "error").mockImplementation(() => {})
      const failure = new Error("pool épuisé")
      vi.spyOn(DirectionHomeQuery.prototype, "call").mockRejectedValue(failure)
      const report = vi.fn<ErrorSubscriber["report"]>()
      const subscriber = { report }
      errorReporter.subscribe(subscriber)
      const model = await read().finally(() => errorReporter.unsubscribe(subscriber))
      expect(model).toMatchObject({ home: null, arrivals: [{ name: "Aya Koné" }], announcements: { cards: [] } })
      expect(report).toHaveBeenCalledExactlyOnceWith(failure, expect.objectContaining({ handled: true, severity: "error" }))
    }),
  )

  it(
    "§3.1 : la secrétaire lit la carte, les chiffres et les niveaux",
    inRollback(async () => {
      const { here, teacherWithClass, home } = await setup()
      await give(await teacherWithClass("Awa"), 21, here)
      const model = await home("secretary")
      expect([model.adoption.nudges.length, model.figures.classrooms, model.levels.length]).toEqual([1, 2, 1])
    }),
  )
})

describe("les directions arrivées depuis moins de 7 jours", () => {
  const long = { joined_via: "code", created_at: daysAgo(10) }

  it(
    "ID-10 : Kofi lit celles d'Aya et de l'invitée ; ni archivée, ni ailleurs, ni soi",
    inRollback(async () => {
      const { here, elsewhere, read } = await setup()
      const [recent, aya] = [daysAgo(1), daysAgo(2)]
      const staff = (first_name: string, of: Id, attributes: Parameters<typeof support.direction>[1]) =>
        support.direction(of, { position: "educator", ...attributes }, { first_name, last_name: "Koné" })
      const kofi = await staff("Kofi", here, long)
      const ayaAccount = await staff("Aya", here, { joined_via: "code", created_at: aya })
      await staff("Awa", here, { joined_via: "invitation", created_at: recent })
      await staff("Partie", here, { joined_via: "code", created_at: recent, archived_at: hoursAgo(1) })
      await staff("Ailleurs", elsewhere, { joined_via: "code", created_at: recent })
      const arrivalsOf = async (user: typeof kofi) => (await (await clientFor(user)).get<DirectionClassroomsModel>(PATH)).json.arrivals
      const awa = { name: "Awa Koné", joinedVia: "invitation", joinedOn: toCalendarDate(recent) }
      expect(await arrivalsOf(kofi)).toEqual([awa, { name: "Aya Koné", joinedVia: "code", joinedOn: toCalendarDate(aya) }])
      expect(await arrivalsOf(ayaAccount)).toEqual([awa])
      await support.direction(here, { ...long, created_at: daysAgo(8), position: "secretary" })
      expect((await read()).arrivals.map(({ name }) => name)).toEqual(["Awa Koné", "Aya Koné"])
    }),
  )

  it(
    "ID-10 : aucune arrivée depuis 7 jours",
    inRollback(async () => {
      const { here, read } = await setup()
      await support.direction(here, { joined_via: "code", created_at: daysAgo(8) })
      expect((await read()).arrivals).toEqual([])
    }),
  )
})

describe("les annonces de l'accueil", () => {
  it(
    "AD-14, AD-15 : la nationale et celle de l'établissement, jamais celles des autres",
    inRollback(async () => {
      const { here, elsewhere, read } = await setup()
      const team = await teamMember()
      await message(team, { title: "Rentrée numérique", audience: "all" })
      await message(team, { title: "Réunion des directions", audience: "school_admins", school_id: here.id })
      await message(team, { title: "Ailleurs", audience: "school_admins", school_id: elsewhere.id })
      await message(team, { title: "Pour les élèves", audience: "students" })
      const { announcements } = await read()
      expect(announcements.cards.map(({ title }) => title).sort()).toEqual(["Rentrée numérique", "Réunion des directions"])
      expect(announcements.anyReadable).toBe(true)
    }),
  )

  it(
    "AD-16 : sans annonce lisible, la section n'a rien à montrer",
    inRollback(async () => {
      const { read } = await setup()
      const team = await teamMember()
      await message(team, { title: "Pour les élèves", audience: "students" })
      await message(team, { title: "Brouillon", audience: "all", status: "draft", published_at: null })
      expect((await read()).announcements).toEqual({ cards: [], anyReadable: false })
    }),
  )
})

/** Tous les champs d'une réponse, à toute profondeur. */
const fieldsOf = (node: unknown): [string, unknown][] =>
  node !== null && typeof node === "object" ? Object.entries(node).flatMap(([key, value]) => [[key, value], ...fieldsOf(value)]) : []

describe("la page d'une classe", () => {
  const settled = (room: Id, first_name: string, last_name: string) =>
    student({ classroom: room, first_name, last_name, joinedVia: "code", joinedAt: daysAgo(30) })

  it(
    "DS-09, CA-7, IL-12 : le lien et le code, les chiffres, puis chaque élève ; ni note, ni contact, ni identifiant interne",
    inRollback(async () => {
      const { klass, detail } = await setup()
      const [given] = [await assignment(klass), await assignment(klass)]
      const aya = await settled(klass, "Aya", "Bamba")
      const koffi = await settled(klass, "Koffi", "Diallo")
      await medal(await handIn(aya, given, 72), "silver")
      const reply = await detail()
      const row = { newcomer: false, joinedVia: "code" }
      expect(reply.json).toEqual({
        publicId: klass.public_id,
        name: "2nde C 1",
        levelName: "2nde",
        levelSlug: "2nde",
        studentsCount: 2,
        assignmentsCount: 2,
        submittedCount: 1,
        medals: { silver: 1 },
        newStudentsCount: 0,
        link: {
          publicId: klass.public_id,
          name: "2nde C 1",
          joinUrl: expect.stringMatching(new RegExp(`^https?://[^/]+/c/${klass.link_token}$`)),
          joinCode: JoinCode.display(klass.join_code),
        },
        gaps: [],
        search: "",
        students: [
          { publicId: aya.public_id, displayName: "Aya Bamba", submittedCount: 1, medals: { silver: 1 }, ...row },
          { publicId: koffi.public_id, displayName: "Koffi Diallo", submittedCount: 0, medals: {}, ...row },
        ],
      })
      // Champ par champ : un code ou un identifiant tiré au hasard peut contenir « 72 ».
      const fields = fieldsOf(reply.json)
      expect(fields.filter(([key]) => /score|percent|grade|mark|contact|^id$/i.test(key))).toEqual([])
      expect(fields.filter(([, value]) => String(value) === "72")).toEqual([])
      expect(reply.text).not.toContain(aya.contact ?? "sans contact")
    }),
  )

  it(
    "CA-12 : les fiches à revoir de la classe, avec leur cours",
    inRollback(async () => {
      const { seconde, klass, detail } = await setup()
      const course = await create("courses", { level_id: seconde.id, status: "published", name: "Géométrie", slug: "geometrie" })
      const thales = await create("essentials", {
        course_id: course.id,
        status: "published",
        name: "Théorème de Thalès",
        slug: "theoreme-de-thales",
      })
      const exercise = await create("exercises", { essential_id: thales.id, status: "published" })
      for (const name of ["Awa", "Bintou"]) {
        const one = await settled(klass, name, "Test")
        await gap(one.id, thales.id, { source_session_id: (await done(one, exercise, 30)).id })
      }
      expect((await detail()).json.gaps).toEqual([
        { essentialSlug: "theoreme-de-thales", essentialName: "Théorème de Thalès", courseSlug: "geometrie", pendingCount: 2 },
      ])
    }),
  )

  it(
    "un exercice fait en remédiation est rendu",
    inRollback(async () => {
      const { klass, detail } = await setup()
      const [x, y] = [await assignment(klass), await assignment(klass)]
      const failed = await handIn(await settled(klass, "Aya", "Bamba"), x, 25)
      await remediation(failed, { id: y.assignable_id }, 80, { classroom_assignment_id: y.id })
      expect((await detail()).json).toMatchObject({
        studentsCount: 1,
        submittedCount: 2,
        students: [{ displayName: "Aya Bamba", submittedCount: 2, medals: {} }],
      })
    }),
  )

  it(
    "FU-49 : une classe sans élève garde ses chiffres, même avec une recherche",
    inRollback(async () => {
      const { detail } = await setup()
      const { status, json } = await detail("?q=aya")
      expect(status).toBe(200)
      expect(json).toMatchObject({ studentsCount: 0, assignmentsCount: 0, submittedCount: 0, medals: {}, students: [] })
    }),
  )

  it(
    "FU-49 : la recherche, sans casse ni accents ni espaces de trop ; les chiffres restent ceux de la classe",
    inRollback(async () => {
      const { klass, detail } = await setup()
      const given = await assignment(klass)
      const aya = await settled(klass, "Aya", "Bamba")
      await settled(klass, "Fanta", "Diabaté")
      await settled(klass, "Koffi", "Diallo")
      await handIn(aya, given, 72)
      const reply = await detail("?q=%20%20DIABATE%20")
      expect(reply.json).toMatchObject({
        search: "DIABATE",
        studentsCount: 3,
        submittedCount: 1,
        students: [{ displayName: "Fanta Diabaté" }],
      })
      expect(reply.json.students).toHaveLength(1)
      expect(reply.text).not.toMatch(/Aya Bamba|Koffi Diallo|Intrus/)
    }),
  )

  it(
    "FU-49 : jamais un élève d'une autre classe ; le début d'un prénom suffit",
    inRollback(async () => {
      const { klass, detail } = await setup()
      await settled(klass, "Aya", "Bamba")
      await settled(klass, "Koffi", "Diallo")
      const none = await detail("?q=int", undefined, "deputy")
      expect([none.json.search, none.json.students]).toEqual(["int", []])
      expect(none.text).not.toContain("Intrus")
      expect((await detail("?q=aya", undefined, "deputy")).json.students.map(({ displayName }) => displayName)).toEqual(["Aya Bamba"])
    }),
  )

  it(
    "IL-13 : les nouveaux d'abord, puis par nom, avec leur voie d'arrivée",
    inRollback(async () => {
      const { klass, detail } = await setup()
      const add = (first_name: string, last_name: string, joinedVia: string, days: number) =>
        student({ classroom: klass, first_name, last_name, joinedVia, joinedAt: daysAgo(days) })
      await add("Koffi", "Yao", "standard", 2)
      await add("Awa", "Bamba", "link", 10)
      await add("Ali", "Cissé", "code", 365)
      const { json } = await detail()
      expect([json.studentsCount, json.newStudentsCount]).toEqual([3, 1])
      expect(json.students.map(({ displayName, newcomer, joinedVia }) => [displayName, newcomer, joinedVia])).toEqual([
        ["Koffi Yao", true, "standard"],
        ["Awa Bamba", false, "link"],
        ["Ali Cissé", false, "code"],
      ])
    }),
  )

  it(
    "ED-34 : l'éducateur garde la page, son lien et ses élèves ; un élève parti n'y est plus",
    inRollback(async () => {
      const { klass, room, detail } = await setup()
      const one = await settled(klass, "Aya", "Kouassi")
      await join(await settled(await room("2nde C 2"), "Koffi", "Yao"), klass, { leftAt: hoursAgo(1) })
      const { status, json } = await detail("", klass, "educator")
      expect(status).toBe(200)
      expect(json.link.joinUrl).toContain(klass.link_token)
      expect(json.students.map(({ publicId }) => publicId)).toEqual([one.public_id])
    }),
  )
})
