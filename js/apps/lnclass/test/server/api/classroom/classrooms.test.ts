import { create } from "@lnclass/db/testing"
import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import { describe, expect } from "vitest"
import type { ClassroomModel } from "#contracts/classroom/classrooms.ts"
import routes from "#server/api/classroom/classrooms.routes.ts"
import { attempt, done, gap, leave, queriesOf, recordMedal, student, update } from "../../../assessment/queries/support.ts"
import { joinClassroom } from "../../../catalog/queries/support.ts"
import { ago, assign, clock, databaseAt, declare, setMaterials, teacherOf, test } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, expectRights, signInAs, testApp } from "../../../support/index.ts"
import { teaching as anyTeaching, knowDays } from "./assigning-support.ts"

databaseAt("2026-10-12T10:00:00Z")
testApp(routes)

type Id = { id: number }
type Classroom = { public_id: string }
/** Une copie rendue a au moins une question. */
async function teaching(...names: Parameters<typeof anyTeaching>) {
  const base = await anyTeaching(...names)
  return { ...base, newExercise: (title: string, count = 1) => base.newExercise(title, count) }
}
const page = (client: Client, classroom: Classroom, query = "") =>
  client.get<ClassroomModel>(`/api/classrooms/${classroom.public_id}${query}`)
const read = async (client: Client, classroom: Classroom, query = ""): Promise<ClassroomModel> => {
  const { status, json } = await page(client, classroom, query)
  expect(status).toBe(200)
  return json
}
const names = ({ roster }: ClassroomModel) => roster?.students.map(({ displayName }) => displayName)
const named = async (classroom: Id, first_name: string, last_name: string) => student(classroom.id, { first_name, last_name })
/** Une copie du devoir avec la médaille de sa clôture ; `blank` : aucune réponse, aucune médaille. */
async function handIn(
  work: { id: number; assignable_id: number },
  pupil: Id,
  score: number,
  { blank = false, ...given }: { blank?: boolean; started_at?: Date; completed_at?: Date } = {},
) {
  const copy = await done(pupil.id, work.assignable_id, score, { classroom_assignment_id: work.id, ...given })
  return blank ? copy : recordMedal(copy)
}
async function reviewed(school: Id, classroom: Id, level: Id, material: Id) {
  const course = await create("courses", { status: "published", level_id: level.id, series_id: null, material_id: material.id })
  const thales = await create("essentials", { status: "published", course_id: course.id, name: "Théorème de Thalès" })
  const optics = await create("courses", { status: "published", level_id: level.id, series_id: null })
  const lenses = await create("essentials", { status: "published", course_id: optics.id, name: "Lentilles" })
  const [awa, bintou] = [await student(classroom.id), await student(classroom.id)]
  for (const pupil of [awa, bintou]) await gap(pupil.id, thales.id)
  await gap(awa.id, lenses.id)
  return { school, course, thales }
}

describe("GET /classrooms/:public_id, les droits", () => {
  test("visiteur, élève et direction refusés ; l'équipe lit", async () => {
    const { classroom } = await teaching()
    await expectRights(`GET /api/classrooms/${classroom.public_id}`, { visitor: 401, student: 403, school_admin: 403, team: 200 })
    await expectRights("GET /api/classrooms/inconnue", { visitor: 401, student: 403, teacher: 404, team: 404 })
  })

  test("un enseignant qui n'enseigne pas (ou plus) dans la classe : 403, sans code, lien ni nom", async () => {
    const { school, classroom, teacher, newClassroom } = await teaching("3ème B")
    await named(classroom, "Mariam", "Traoré")
    const colleague = await teacherOf({ school, classrooms: [await newClassroom()] })
    const elsewhere = await create("schools")
    const foreigner = await teacherOf({ school: elsewhere, classrooms: [await create("classrooms", { school_id: elsewhere.id })] })
    const former = await teacherOf({ school })
    for (const reader of [colleague, foreigner, former]) {
      const { status, text } = await page(await clientFor(reader), classroom)
      expect(status).toBe(403)
      expect(text).not.toMatch(/Mariam|Traoré|3ème B/)
      expect(text).not.toContain(classroom.link_token)
      expect(text.toLowerCase()).not.toContain(classroom.join_code.toLowerCase())
    }
    expect((await page(await clientFor(teacher), classroom)).status).toBe(200)
  })

  test("un élève, même de la classe : 403 sans la liste", async () => {
    const { classroom } = await teaching()
    const awa = await named(classroom, "Awa", "Bamba")
    await named(classroom, "Koffi", "Yao")
    const { status, text } = await page(await clientFor(awa), classroom)
    expect([status, /Koffi|Yao/.test(text)]).toEqual([403, false])
  })

  test("ADR-0088 : une classe archivée n'a plus de page, pour l'enseignant comme pour l'équipe ; restaurée, elle revient", async () => {
    const { teacher, classroom } = await teaching()
    await named(classroom, "Aya", "Kouassi")
    await update("classrooms", classroom.id, { status: "archived", archived_at: new Date() })
    const clients = [await clientFor(teacher), await signInAs("team")]
    for (const client of clients) {
      const { status, text } = await page(client, classroom)
      expect([status, text.includes("Kouassi")]).toEqual([404, false])
    }
    await update("classrooms", classroom.id, { status: "active", archived_at: null })
    for (const client of clients) expect((await page(client, classroom)).status).toBe(200)
  })
})

describe("l'en-tête et le lien", () => {
  test("retour selon le rôle, sigle, année, effectif, code et lien ; rien d'interne ni de privé", async () => {
    const { school, teacher, classroom, newExercise } = await teaching()
    await update("schools", school.id, { sigle: "LCA", name: "Lycée Classique d'Abidjan" })
    const awa = await named(classroom, "Awa", "Bamba")
    await update("users", awa.id, { contact: "0102030405" })
    await named(classroom, "Koffi", "Yao")
    await done(awa.id, (await newExercise("Seule")).id, 85)

    const client = await clientFor(teacher)
    const { text, json } = await page(client, classroom)
    expect(json).toMatchObject({
      publicId: classroom.public_id,
      name: "6ème 1",
      backHref: "/teachers",
      schoolLabel: "LCA",
      schoolYear: classroom.school_year,
      studentsCount: 2,
      sessionDays: [],
      noMaterial: false,
      today: new Date().toISOString().slice(0, 10),
      assignments: [],
      gaps: [],
      link: {
        publicId: classroom.public_id,
        name: "6ème 1",
        joinUrl: `http://localhost/c/${classroom.link_token}`,
        joinCode: JoinCode.display(classroom.join_code),
      },
    })
    expect(json.roster?.students).toEqual([
      { publicId: awa.public_id, displayName: "Awa Bamba", photoUrl: null, lateCount: 0, assignedCount: 0 },
      expect.objectContaining({ displayName: "Koffi Yao" }),
    ])
    // IE-22 : ni numéro, même masqué, ni note, ni palier dans la réponse.
    expect(text).not.toMatch(/0102030405|••|contact|score|comprehension|"id"/i)

    const team = await read(await signInAs("team"), classroom)
    expect([team.backHref, team.sessionDays]).toEqual([`/teams/schools/${school.public_id}`, null])
    expect(team.link).toEqual(json.link)
    await update("schools", school.id, { sigle: " " })
    expect((await read(client, classroom)).schoolLabel).toBe("Lycée Classique d'Abidjan")
  })

  test("CA-15 : les jours de l'enseignant connecté, dans l'ordre", async () => {
    const { school, teacher, classroom } = await teaching()
    await knowDays(teacher, classroom, [4, 1])
    const colleague = await teacherOf({ school, classrooms: [classroom] })
    expect((await read(await clientFor(teacher), classroom)).sessionDays).toEqual([1, 4])
    expect((await read(await clientFor(colleague), classroom)).sessionDays).toEqual([])
  })

  test("une classe vide : l'inscription, sans liste ni devoirs", async () => {
    const { teacher, classroom } = await teaching()
    const json = await read(await clientFor(teacher), classroom)
    expect(json).toMatchObject({ studentsCount: 0, roster: null, assignments: [], gaps: [], link: { publicId: classroom.public_id } })
  })
})

describe("les devoirs", () => {
  test("CA-I1 : faits et pas encore faits ; l'échéance passée se lit, l'équipe les voit aussi", async () => {
    const { teacher, classroom, newExercise } = await teaching()
    const overdue = await assign(classroom, await newExercise("La méiose"), { due_on: "2026-10-08" })
    const open = await assign(classroom, await newExercise("Les gamètes"))
    const [awa] = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
    await handIn(overdue, awa, 80)
    for (const client of [await clientFor(teacher), await signInAs("team")]) {
      const { assignments } = await read(client, classroom)
      const rows = Object.fromEntries(assignments.map((row) => [row.publicId, row]))
      expect(rows[overdue.public_id]).toEqual({
        publicId: overdue.public_id,
        exerciseTitle: "La méiose",
        exerciseType: expect.any(String),
        materialName: "SVT",
        materialSlug: expect.any(String),
        dueOn: "2026-10-08",
        counts: { done: 1, pending: 2 },
      })
      expect(rows[open.public_id]).toMatchObject({ dueOn: null, counts: { done: 0, pending: 3 } })
    }
  })

  test("une remédiation sur l'assignation compte ; hors d'elle, commencée, d'un parti ou d'un anonymisé, non", async () => {
    const { classroom, teacher, newClassroom, newExercise, essential } = await teaching()
    const exercise = await newExercise("Les tissus")
    const work = await assign(classroom, exercise)
    const [present, other, remediated, gone, hidden] = await Promise.all([1, 2, 3, 4, 5].map(() => student(classroom.id)))
    if (!present || !other || !remediated || !gone || !hidden) throw new Error("élèves manquants")
    await handIn(work, present, 50)
    await handIn(await assign(await newClassroom(), exercise), other, 100)
    await handIn(await assign(classroom, await newExercise("Autre")), other, 100)
    await done(other.id, exercise.id, 100, { knowledge_gap_id: (await gap(other.id, essential.id)).id, kind: "remediation" })
    await done(other.id, exercise.id, 0, { classroom_assignment_id: work.id, status: "started", score_percent: null, completed_at: null })
    const own = await gap(remediated.id, essential.id)
    await done(remediated.id, exercise.id, 100, { classroom_assignment_id: work.id, knowledge_gap_id: own.id, kind: "remediation" })
    await handIn(work, gone, 100)
    await leave(gone.id)
    await handIn(work, hidden, 100)
    await update("users", hidden.id, { anonymized_at: new Date() })

    const { assignments } = await read(await clientFor(teacher), classroom)
    expect(assignments.find(({ publicId }) => publicId === work.public_id)?.counts).toEqual({ done: 2, pending: 1 })
  })

  test("sans élève présent : 0 sur 0", async () => {
    const { classroom, teacher, newExercise } = await teaching()
    const work = await assign(classroom, await newExercise("Les tissus"))
    const gone = await student(classroom.id)
    await handIn(work, gone, 100)
    await leave(gone.id)
    const { assignments } = await read(await clientFor(teacher), classroom)
    expect(assignments.map(({ counts }) => counts)).toEqual([{ done: 0, pending: 0 }])
  })

  test("l'enseignant ne voit que les devoirs de ses matières ; l'équipe, tous ; sans matière déclarée, aucun", async () => {
    const { school, classroom, teacher, newExercise } = await teaching()
    const french = await teaching("Ailleurs", "Français")
    const owner = await teacherOf({ school, materials: [french.material], classrooms: [classroom] })
    const undeclared = await teacherOf({ school, classrooms: [classroom] })
    await student(classroom.id)
    await assign(classroom, await french.newExercise("Les accords"))
    await assign(classroom, await newExercise("Les limites"))
    const titles = async (client: Client) => {
      const { assignments, noMaterial } = await read(client, classroom)
      return [noMaterial, assignments.map(({ exerciseTitle }) => exerciseTitle).sort()]
    }
    expect(await titles(await clientFor(teacher))).toEqual([false, ["Les limites"]])
    expect(await titles(await clientFor(owner))).toEqual([false, ["Les accords"]])
    expect(await titles(await clientFor(undeclared))).toEqual([true, []])
    expect(await titles(await signInAs("team"))).toEqual([false, ["Les accords", "Les limites"]])
  })

  test("le nombre de requêtes ne dépend pas du nombre de devoirs", async () => {
    const { classroom, teacher, newExercise } = await teaching()
    const pupils = [await student(classroom.id), await student(classroom.id), await student(classroom.id)]
    const homework = async (title: string, score: number) => {
      const work = await assign(classroom, await newExercise(title))
      for (const pupil of pupils) await handIn(work, pupil, score)
    }
    await homework("Un", 80)
    const client = await clientFor(teacher)
    await read(client, classroom)
    const one = await queriesOf(() => read(client, classroom))
    await homework("Deux", 60)
    await homework("Trois", 60)
    const three = await queriesOf(() => read(client, classroom))
    expect([one.result.assignments.length, three.result.assignments.length]).toEqual([1, 3])
    expect(three.statements).toHaveLength(one.statements.length)
  })
})

describe("la liste des élèves", () => {
  test("IL-13 : les nouveaux en tête et comptés, puis l'ordre des noms", async () => {
    const { classroom, teacher } = await teaching()
    const arrivals = [
      ["Awa", "Bamba", ago(10)],
      ["Koffi", "Yao", ago(2)],
      ["Ali", "Cissé", ago(365)],
    ] as const
    for (const [first_name, last_name, joined_at] of arrivals)
      await joinClassroom(classroom, await create("users", { role: "student", first_name, last_name }), { joined_at })
    const json = await read(await clientFor(teacher), classroom)
    expect([json.roster?.newCount, names(json)]).toEqual([1, ["Koffi Yao", "Awa Bamba", "Ali Cissé"]])
    clock("2026-10-30T10:00:00Z")
    expect((await read(await clientFor(teacher), classroom)).roster?.newCount).toBe(0)
  })

  test("FU-26, FU-48 : la recherche filtre par nom et n'en change pas l'effectif ; sans résultat, une liste vide", async () => {
    const { classroom, teacher } = await teaching()
    await named(classroom, "Awa", "Bamba")
    await named(classroom, "Koffi", "Yao")
    const client = await clientFor(teacher)
    const found = await read(client, classroom, "?q=awa")
    expect([names(found), found.studentsCount, found.roster?.search]).toEqual([["Awa Bamba"], 2, "awa"])
    const nobody = await read(client, classroom, "?q=zzz")
    expect([names(nobody), nobody.studentsCount, nobody.roster?.search]).toEqual([[], 2, "zzz"])
  })

  test("CA-8 : les retards et les à jour, en chiffres et en filtres ; les en retard d'abord", async () => {
    const { classroom, teacher, newExercise } = await teaching()
    const works = []
    for (const title of ["Un", "Deux", "Trois"]) works.push(await assign(classroom, await newExercise(title), { due_on: "2026-10-08" }))
    const [first] = works
    if (!first) throw new Error("devoir manquant")
    const at = { started_at: new Date("2026-10-07T09:00:00Z"), completed_at: new Date("2026-10-07T10:00:00Z") }
    const ange = await named(classroom, "Ange", "Aka")
    const aya = await named(classroom, "Aya", "Kouadio")
    await named(classroom, "Yann", "Gbagbo")
    await handIn(first, aya, 90, at)
    for (const work of works) await handIn(work, ange, 80, at)
    const client = await clientFor(teacher)

    const json = await read(client, classroom)
    expect(json.roster).toMatchObject({ lateTotal: 2, upToDateTotal: 1, badge: null, state: null })
    expect(names(json)?.at(-1)).toBe("Ange Aka")
    const states = json.roster?.students.map(({ displayName, lateCount, assignedCount }) => [displayName, lateCount, assignedCount])
    expect(states).toEqual(expect.arrayContaining([["Aya Kouadio", 2, 3], ["Yann Gbagbo", 3, 3], ["Ange Aka", 0, 3]])) // biome-ignore format: table

    const late = await read(client, classroom, "?state=late")
    expect([late.roster?.state, names(late)?.sort()]).toEqual(["late", ["Aya Kouadio", "Yann Gbagbo"]])
    const fresh = await read(client, classroom, "?state=up_to_date")
    expect([fresh.roster?.state, names(fresh)]).toEqual(["up_to_date", ["Ange Aka"]])
  })

  test("CA-8 : sans devoir, ni chiffres ni état ; sans retard, zéro en retard", async () => {
    const { classroom, teacher, newExercise } = await teaching()
    const pupil = await student(classroom.id)
    const client = await clientFor(teacher)
    expect((await read(client, classroom)).roster).toMatchObject({
      lateTotal: null,
      upToDateTotal: null,
      students: [{ assignedCount: 0, lateCount: 0 }],
    })
    await handIn(await assign(classroom, await newExercise("Un"), { due_on: "2026-10-14" }), pupil, 90)
    expect((await read(client, classroom)).roster).toMatchObject({
      lateTotal: 0,
      upToDateTotal: 1,
      students: [{ assignedCount: 1, lateCount: 0 }],
    })
  })

  test("CA-I2 : un filtre par badge ; « Pas encore » garde les copies vides ; une clé inconnue montre tout ; la recherche s'y combine", async () => {
    const { classroom, teacher, newExercise } = await teaching()
    const work = await assign(classroom, await newExercise("Un"))
    const pupils = [["Awa", "Or", 95], ["Awa", "Argent", 75], ["Bakary", "Bas", 30], ["Koffi", "Or", 95]] as const // biome-ignore format: table
    for (const [first, last, score] of pupils) await handIn(work, await named(classroom, first, last), score)
    await handIn(work, await named(classroom, "Zoé", "Vide"), 0, { blank: true })
    await named(classroom, "Yao", "Attend")
    const client = await clientFor(teacher)
    const filtered = async (query: string) => {
      const json = await read(client, classroom, query)
      return [json.roster?.badge, names(json)?.sort()]
    }
    expect(await filtered("?badge=gold")).toEqual(["gold", ["Awa Or", "Koffi Or"]])
    expect(await filtered("?badge=gold&q=awa")).toEqual(["gold", ["Awa Or"]])
    expect(await filtered("?badge=none")).toEqual(["none", ["Yao Attend", "Zoé Vide"]])
    expect(await filtered("?badge=bronze")).toEqual(["bronze", ["Bakary Bas"]])
    expect(await filtered("?badge=diamond")).toEqual(["diamond", []])
    const [badge, everyone] = await filtered("?badge=platine")
    expect([badge, everyone?.length]).toEqual([null, 6])
    expect((await read(client, classroom)).roster?.notYetTotal).toBe(2)
  })

  test("la liste lit la médaille de la copie du devoir, même montée ensuite en faisant l'exercice seul", async () => {
    const { classroom, teacher, newExercise } = await teaching()
    const work = await assign(classroom, await newExercise("Un", 1))
    const awa = await named(classroom, "Awa", "Kone")
    const copy = await handIn(work, awa, 72)
    await attempt(copy)
    const solo = await done(awa.id, copy.exercise_id, 100)
    await recordMedal(solo)
    const client = await clientFor(teacher)
    expect(names(await read(client, classroom, "?badge=silver"))).toEqual(["Awa Kone"])
    expect(names(await read(client, classroom, "?badge=diamond"))).toEqual([])
  })
})

describe("les fiches à revoir", () => {
  test("la fiche de la matière de l'enseignant, avec son nombre d'élèves ; l'équipe voit tout", async () => {
    const { school, level, material, classroom, teacher } = await teaching()
    const { course, thales } = await reviewed(school, classroom, level, material)
    const row = { essentialSlug: thales.slug, essentialName: "Théorème de Thalès", courseSlug: course.slug, pendingCount: 2 }
    expect((await read(await clientFor(teacher), classroom)).gaps).toEqual([row])
    const { gaps } = await read(await signInAs("team"), classroom)
    expect(gaps).toEqual([row, expect.objectContaining({ essentialName: "Lentilles", pendingCount: 1 })])
  })

  test("les plus manquées d'abord ; aucun bloc sans fiche à revoir", async () => {
    const { classroom, teacher, course } = await teaching()
    const client = await clientFor(teacher)
    const pupils = await Promise.all([1, 2, 3, 4].map(() => student(classroom.id)))
    expect((await read(client, classroom)).gaps).toEqual([])
    for (const [name, count] of [
      ["Une", 1],
      ["Quatre", 4],
      ["Deux", 2],
      ["Trois", 3],
    ] as const) {
      const { id } = await create("essentials", { status: "published", course_id: course.id, name, position: 10 + count })
      for (const pupil of pupils.slice(0, count)) await gap(pupil.id, id)
    }
    const { gaps } = await read(client, classroom)
    expect(gaps.map(({ essentialName }) => essentialName)).toEqual(["Quatre", "Trois", "Deux", "Une"])
  })

  test("une seconde classe déclarée ne mélange rien", async () => {
    const { school, level, material, classroom, teacher, newClassroom } = await teaching()
    const second = await newClassroom()
    await declare(teacher, second)
    await setMaterials(teacher, school, [material])
    await reviewed(school, classroom, level, material)
    await student(second.id)
    expect((await read(await clientFor(teacher), second)).gaps).toEqual([])
  })
})
