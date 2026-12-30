import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it, vi } from "vitest"
import type {
  CourseModel,
  CourseSheetModel,
  StaffCoursesModel,
  StudentCoursesModel,
  TeacherCoursesModel,
} from "#contracts/catalog/courses.ts"
import courses from "#server/api/catalog/courses.routes.ts"
import { EssentialReadRepository } from "#server/infrastructure/assessment/repositories/essential-read-repository.ts"
import { EssentialRepository } from "#server/infrastructure/catalog/repositories/essential-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import {
  assign,
  type CourseRow,
  countQueries,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  createSubject,
  exerciseOf,
  hoursAgo,
  joinSchool,
  lessonWide,
  linkLevelSeries,
  slugs,
} from "../../../catalog/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { signInStudentFor } from "./revision-support.ts"

withDatabase()
testApp(courses)

type Id = { id: number }
type Slug = { slug: string }
const NEXT = "&frame=courses"
const page = (course: Slug) => `/api/courses/${course.slug}`
const fiche = (course: Slug) => `${page(course)}/fiche`
const titles = ({ lessons }: { lessons: { rows: { name: string }[] } }) => lessons.rows.map(({ name }) => name)

/** Le programme de courses_controller_test : Tle et 2nde, SVT avant Philosophie. */
async function programme() {
  const tle = await createLevel("Tle", 7)
  const seconde = await createLevel("2nde", 5)
  const svt = await createMaterial("SVT", { category: "science", position: 3 })
  const philo = await createMaterial("Philosophie", { category: "literature", position: 7 })
  const d = await createSeries("D")
  await linkLevelSeries(tle, d)
  const genetique = await createCourse({
    name: "Génétique et évolution",
    subtitle: "Du gène à l'espèce",
    level: tle,
    series: d,
    material: svt,
  })
  const conscience = await createCourse({ name: "La conscience", level: tle, material: philo })
  const draft = await createCourse({ name: "Brouillon de cours", level: seconde, material: svt, status: "draft" })
  const archived = await createCourse({ name: "Cours archivé", level: seconde, material: svt, status: "archived" })
  return { tle, seconde, svt, philo, d, genetique, conscience, draft, archived }
}
/** Un enseignant de ces matières dans son établissement, avec ses classes. */
async function teacherOf(materials: Id[], classrooms: { level_id: number; series_id?: number | null }[] = []) {
  const teacher = await signInAs("teacher")
  const own = { teacher_id: teacher.user.id, school_id: teacher.schoolId ?? 0 }
  for (const material of materials) await create("teacher_school_materials", { ...own, material_id: material.id })
  for (const { level_id, series_id = null } of classrooms) {
    const classroom = await createClassroom({ school_id: own.school_id, level_id, series_id })
    await create("teacher_classrooms", { teacher_id: own.teacher_id, classroom_id: classroom.id })
  }
  return teacher
}
const read = (student: Id, essential: Id, last_read_at = new Date()) =>
  create("essential_reads", { student_id: student.id, essential_id: essential.id, first_read_at: last_read_at, last_read_at })
const readIds = async () =>
  (await db().selectFrom("essential_reads").select("essential_id").orderBy("essential_id").execute()).map((r) => r.essential_id)

it(
  "les droits du catalogue, d'une leçon et de sa fiche",
  inRollback(async () => {
    const { genetique } = await programme()
    const everyone = { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 }
    await expectRights("GET /api/courses", everyone)
    // L'élève sans classe et l'enseignant sans matière n'ouvrent pas la leçon.
    for (const path of [page(genetique), fiche(genetique)] as `/${string}`[])
      await expectRights(`GET ${path}`, { ...everyone, student: 404, teacher: 404 })
  }),
)

it(
  "l'élève lit les leçons publiées de son niveau, par matière dans l'ordre du programme, sans statut ni identifiant",
  inRollback(async () => {
    const { genetique, seconde } = await programme()
    await createCourse({ name: "Autre niveau", level: seconde })
    const { json, text } = await (await signInStudentFor(genetique)).get<StudentCoursesModel>("/api/courses")
    expect(json).toMatchObject({ view: "student", filters: {}, title: null, hasClassroom: true })
    expect(json.lessons).toEqual({
      rows: [
        {
          slug: "genetique-et-evolution",
          name: "Génétique et évolution",
          subtitle: "Du gène à l'espèce",
          materialSlug: "svt",
          materialName: "SVT",
          progress: "new",
        },
        expect.objectContaining({ slug: "la-conscience", subtitle: null }),
      ],
      page: 1,
      pages: 1,
      total: 2,
      counts: { svt: 1, philosophie: 1 },
    })
    expect(json.materials).toEqual([
      { slug: "svt", name: "SVT" },
      { slug: "philosophie", name: "Philosophie" },
    ])
    expect(json.cards).toMatchObject({ material: "svt", total: 1 })
    expect(text).not.toMatch(/"id"|status|published|category/)
  }),
)

it(
  "une série dans l'adresse réduit le catalogue de l'élève, sans l'élargir ; la recherche ignore la casse et les accents",
  inRollback(async () => {
    const { genetique, tle, svt, seconde } = await programme()
    await createCourse({ name: "Mécanique", level: tle, series: await createSeries("C"), material: svt })
    const student = await signInStudentFor(genetique)
    const found = async (query: string) => titles((await student.get<StudentCoursesModel>(`/api/courses?${query}`)).json)
    expect(await found("level=tle&series=c")).toEqual(["La conscience"])
    expect(await found("q=GENETI")).toEqual(["Génétique et évolution"])
    expect(await found(`level=${seconde.slug}`)).toEqual([])
    expect(await found("q=zzz")).toEqual([])
  }),
)

it(
  "CA-13 : la matière de l'adresse donne sa vue, recherche comprise ; inconnue, la page « Cours » vide, jamais une erreur",
  inRollback(async () => {
    const { genetique, tle, svt } = await programme()
    await createCourse({ name: "Mitose", level: tle, material: svt })
    await createMaterial("Anglais")
    const student = await signInStudentFor(genetique)
    const get = async (query: string) => (await student.get<StudentCoursesModel>(`/api/courses?${query}`)).json
    const view = await get("material=svt")
    expect(view).toMatchObject({
      view: "material",
      filters: { material: "svt" },
      material: { slug: "svt", name: "SVT" },
      lessons: { total: 2 },
    })
    expect(view).not.toHaveProperty("cards")
    expect(view).not.toHaveProperty("lessons.counts")
    expect(titles(await get("material=svt&q=mito"))).toEqual(["Mitose"])

    expect(await get("material=inconnue&page=2&after_material[]=x")).toMatchObject({ view: "student", title: null, lessons: { total: 0 } })
    // CA-E15 : une matière connue qui n'est pas la sienne ouvre la première de la grille.
    expect(await get("material=anglais")).toMatchObject({ view: "student", title: { slug: "anglais" }, cards: { material: "svt" } })
  }),
)

it(
  "O-C02 : 30 leçons : 24 tuiles, puis les 6 autres, seules",
  inRollback(async () => {
    const { genetique, tle } = await programme()
    const maths = await createMaterial("Mathématiques", { position: 1 })
    for (let index = 10; index < 40; index++) await createCourse({ name: `Algèbre ${index}`, level: tle, material: maths })
    const student = await signInStudentFor(genetique)
    const first = (await student.get<StudentCoursesModel>("/api/courses?material=mathematiques")).json
    expect(first.lessons).toMatchObject({ page: 1, pages: 2, total: 30 })
    expect(first.lessons.rows).toHaveLength(24)
    const next = (await student.get<StudentCoursesModel["lessons"]>(`/api/courses?material=mathematiques&page=2${NEXT}`)).json
    expect(next).toMatchObject({ page: 2, pages: 2 })
    expect(next).not.toHaveProperty("view")
    expect(next.rows).toHaveLength(6)

    // CA-15 : le compte de chaque matière vaut pour toute la liste.
    const all = (await student.get<StudentCoursesModel>("/api/courses")).json
    expect(all.lessons).toMatchObject({ total: 32, counts: { mathematiques: 30, svt: 1, philosophie: 1 } })
    const rest = (await student.get<StudentCoursesModel["lessons"]>(`/api/courses?after_material=mathematiques&page=2${NEXT}`)).json
    expect(rest.rows.map(({ materialSlug }) => materialSlug)).toEqual([...Array(6).fill("mathematiques"), "svt", "philosophie"])
  }),
)

it(
  "O-C02 : la matière demandée par un morceau de leçons est gardée par les suivants ; une matière inconnue donne la première",
  inRollback(async () => {
    const { conscience, tle, svt } = await programme()
    await createCourse({ name: "Cellule vivante", level: tle, material: svt })
    const student = await signInStudentFor(conscience)
    const lessons = async (query: string) => (await student.get<{ material: string }>(`/api/courses?${query}&frame=lessons`)).json.material
    for (const material of ["philosophie", "svt", "philosophie"]) {
      expect(await lessons(`material=${material}`)).toBe(material)
      expect(await lessons("page=1")).toBe(material)
    }
    expect(await lessons("material=matiere-inconnue&page=2")).toBe("philosophie")
    expect((await student.get<StudentCoursesModel>("/api/courses")).json.cards?.material).toBe("philosophie")

    const newcomer = await signInStudentFor(conscience)
    const { json } = await newcomer.get<object>("/api/courses?material=matiere-inconnue&page=2&frame=lessons")
    expect(json).toMatchObject({ material: "svt", page: 1 })
  }),
)

it(
  "CA-E14 : un élève sans classe a la page sans bloc de leçons, même s'il cherche ; la page suivante des leçons répond 404",
  inRollback(async () => {
    await programme()
    const student = await signInAs("student")
    for (const query of ["", "?q=x", "?material=svt"])
      expect((await student.get(`/api/courses${query}`)).json).toMatchObject({ hasClassroom: false, materials: [], cards: null })
    for (const query of ["page=2", "material=svt&page=2"])
      expect((await student.get(`/api/courses?${query}&frame=lessons`)).status).toBe(404)
  }),
)

it(
  "CA-E6, CA-E14 : l'avancement de chaque leçon, ses notions et celles à revoir, pour cet élève seulement",
  inRollback(async () => {
    const { genetique } = await programme()
    const first = await createEssential(genetique, { name: "La méiose" })
    const second = await createEssential(genetique, { name: "La mitose" })
    const [student, other] = [await signInStudentFor(genetique), await signInStudentFor(genetique)]
    const gap = { status: "pending" }
    await create("knowledge_gaps", { student_id: student.user.id, essential_id: second.id, ...gap })
    await create("knowledge_gaps", { student_id: other.user.id, essential_id: first.id, ...gap })
    const progress = async () => (await student.get<StudentCoursesModel>("/api/courses")).json.lessons.rows[0]?.progress

    await read(student.user, second)
    expect(await progress()).toBe("started")
    await read(student.user, first, hoursAgo(24))
    expect(await progress()).toBe("done")
    const { cards } = (await student.get<StudentCoursesModel>("/api/courses")).json
    expect(cards?.rows[0]?.essentials).toEqual([
      { slug: "la-meiose", name: "La méiose", review: false },
      { slug: "la-mitose", name: "La mitose", review: true },
    ])
  }),
)

it(
  "CA-E14 : l'ordre du programme (1, 2, 10), dans les tuiles et dans les cartes",
  inRollback(async () => {
    const { genetique, tle, svt, d } = await programme()
    for (const [name, number] of [
      ["Suites", 10],
      ["Dérivées", 2],
      ["Limites", 1],
    ] as const)
      await createCourse({ name, subtitle: `Leçon ${number} · Progression DPFC 2026-2027`, level: tle, series: d, material: svt })
    const student = await signInStudentFor(genetique)
    const order = ["Limites", "Dérivées", "Suites", "Génétique et évolution"]
    expect(titles((await student.get<StudentCoursesModel>("/api/courses?material=svt")).json)).toEqual(order)
    expect((await student.get<StudentCoursesModel>("/api/courses")).json.cards?.rows.map(({ name }) => name)).toEqual(order)
  }),
)

it(
  "le même nombre de requêtes pour 2 leçons et pour 25",
  inRollback(async () => {
    const { genetique, tle, svt } = await programme()
    const student = await signInStudentFor(genetique)
    const paths = ["", "?q=e", "?material=svt"].map((query) => `/api/courses${query}`)
    const measure = async () => {
      const counts: number[] = []
      for (const path of paths) counts.push(await countQueries(() => student.get(path)))
      return counts
    }
    await read(student.user, await createEssential(genetique))
    await measure()
    const few = await measure()
    for (let index = 0; index < 23; index++)
      await read(student.user, await createEssential(await createCourse({ level: tle, material: svt })))
    expect(await measure()).toEqual(few)
  }),
)

it(
  "l'équipe voit tout avec le statut, la direction le publié sans statut ; les listes gardent leurs options",
  inRollback(async () => {
    const { svt, d, tle, seconde } = await programme()
    const c = await createSeries("C")
    await linkLevelSeries(tle, c)
    await linkLevelSeries(seconde, c)
    await linkLevelSeries(seconde, d)
    const { json, text } = await (await signInAs("team")).get<StaffCoursesModel>("/api/courses")
    expect(json).toMatchObject({ view: "staff", isTeam: true, filters: {}, lessons: { total: 4 } })
    expect(json.lessons.rows.map(({ status }) => status).sort()).toEqual(["archived", "draft", "published", "published"])
    expect(json.lessons.rows.find(({ slug }) => slug === "genetique-et-evolution")).toEqual({
      slug: "genetique-et-evolution",
      name: "Génétique et évolution",
      subtitle: "Du gène à l'espèce",
      materialName: "SVT",
      materialCategory: "science",
      levelName: "Tle",
      seriesName: "D",
      status: "published",
    })
    expect(json.options.levels.map(({ name }) => name)).toEqual(["2nde", "Tle"])
    expect(json.options.series).toEqual([
      { slug: "c", name: "C" },
      { slug: "d", name: "D" },
    ])
    expect(slugs(json.options.materials)).toEqual(["philosophie", svt.slug])
    expect(text).not.toContain('"id"')

    const admin = (await (await signInAs("school_admin")).get<StaffCoursesModel>("/api/courses")).json
    expect(admin).toMatchObject({ view: "staff", isTeam: false, lessons: { total: 2 } })
    expect(admin.lessons.rows[0]).not.toHaveProperty("status")
  }),
)

it(
  "RE-14, FU-47 : les filtres de l'équipe se combinent ; un filtre vide n'est pas gardé",
  inRollback(async () => {
    const { tle, seconde, d, philo } = await programme()
    const maths = await createMaterial("Mathématiques")
    const c = await createSeries("C")
    await createCourse({ name: "Analyse", level: tle, material: maths })
    await createCourse({ name: "Probabilités", level: tle, series: d, material: maths })
    await createCourse({ name: "Arithmétique", level: tle, series: c, material: maths })
    await createCourse({ name: "Mécanique", level: tle, series: d })
    await createCourse({ name: "Mathématiques 3e", level: seconde, material: philo })
    const team = await signInAs("team")
    const get = async (query: string) => (await team.get<StaffCoursesModel>(`/api/courses?${query}`)).json
    expect(titles(await get("level=tle&series=d&material=mathematiques")).sort()).toEqual(["Analyse", "Probabilités"])
    expect(titles(await get("q=MATHEMATIQUES"))).toEqual(["Mathématiques 3e"])
    expect(titles(await get("q=mathematiques&level=tle"))).toEqual([])
    expect((await get("q=+&level=&material=svt")).filters).toEqual({ material: "svt" })
  }),
)

it(
  "lot E4 : 24 cartes, puis les 4 autres avec les filtres ; ouverte directement, la page 2 est entière",
  inRollback(async () => {
    const { seconde, svt } = await programme()
    for (let index = 0; index < 25; index++) await createCourse({ level: seconde, material: svt })
    const team = await signInAs("team")
    expect((await team.get<StaffCoursesModel>("/api/courses?material=svt")).json.lessons).toMatchObject({ total: 28, page: 1, pages: 2 })
    const next = (await team.get<StaffCoursesModel["lessons"]>(`/api/courses?material=svt&page=2${NEXT}`)).json
    expect(next.rows).toHaveLength(4)
    expect((await team.get("/api/courses?material=svt&page=2")).json).toMatchObject({ view: "staff", lessons: { page: 2, total: 28 } })
  }),
)

it(
  "CA-5 : l'enseignant voit sa matière aux niveaux et séries de ses classes, publiée, rien d'autre",
  inRollback(async () => {
    const { tle, seconde, d } = await programme()
    const maths = await createMaterial("Mathématiques", { shortname: "Maths" })
    await createCourse({ name: "Probabilités", level: tle, series: d, material: maths })
    await createCourse({ name: "Analyse", level: tle, material: maths })
    await createCourse({ name: "Arithmétique", level: tle, series: await createSeries("C"), material: maths })
    await createCourse({ name: "Calcul littéral", level: seconde, material: maths })
    await createCourse({ name: "Mécanique", level: tle, series: d })
    for (const status of ["draft", "archived"]) await createCourse({ level: tle, series: d, material: maths, status })
    const teacher = await teacherOf([maths], [{ level_id: tle.id, series_id: d.id }])
    const get = async (query = "") => (await teacher.get<TeacherCoursesModel>(`/api/courses${query}`)).json

    const all = await get()
    expect(titles(all).sort()).toEqual(["Analyse", "Probabilités"])
    expect(all).toMatchObject({ view: "teacher", levelLabel: null, hasClassroom: true, filters: { material: "mathematiques" } })
    expect(all.materials).toEqual([{ slug: "mathematiques", name: "Mathématiques", shortname: "Maths" }])
    expect(Object.keys(all.lessons.rows[0] ?? {}).sort()).toEqual(["levelName", "materialSlug", "name", "seriesName", "slug", "subtitle"])
    // Lot D : le titre dit le niveau de l'adresse, sans ouvrir un niveau où il n'a pas de classe.
    expect((await get("?level=tle&series=d")).levelLabel).toBe("Tle D")
    expect((await get("?level=tle&series=c")).levelLabel).toBe("Tle")
    expect((await get("?level=inconnu")).levelLabel).toBeNull()
    expect(titles(await get(`?level=${seconde.slug}&material=mathematiques`))).toEqual([])
  }),
)

it(
  "CA-N1 : une matière à la fois, parmi celles de l'établissement courant ; celle d'un autre établissement donne la première",
  inRollback(async () => {
    const { tle, d, svt } = await programme()
    const maths = await createMaterial("Mathématiques", { shortname: "Maths" })
    const pc = await createMaterial("Physique-Chimie", { shortname: "PC" })
    for (const [name, material] of [
      ["Limites", maths],
      ["Dérivées", maths],
      ["Mécanique", pc],
    ] as const)
      await createCourse({ name, level: tle, series: d, material })
    const teacher = await teacherOf([maths, pc], [{ level_id: tle.id, series_id: d.id }])
    await joinSchool(teacher.user, await create("schools"), [svt])
    const get = async (query: string) => (await teacher.get<TeacherCoursesModel>(`/api/courses?level=tle&series=d${query}`)).json

    const first = await get("")
    expect(first.materials.map(({ shortname }) => shortname)).toEqual(["Maths", "PC"])
    expect(titles(first).sort()).toEqual(["Dérivées", "Limites"])
    expect(titles(await get("&material=physique-chimie"))).toEqual(["Mécanique"])
    expect(await get("&material=svt")).toMatchObject({ filters: { material: "mathematiques" }, lessons: { total: 2 } })
    expect(titles(await get("&material=mathematiques&q=limi"))).toEqual(["Limites"])
  }),
)

it(
  "un enseignant sans matière n'a ni matière ni leçon ; sans classe, aucune leçon",
  inRollback(async () => {
    const { tle, svt } = await programme()
    const without = await teacherOf([], [{ level_id: tle.id }])
    expect((await without.get("/api/courses?material=svt")).json).toMatchObject({
      materials: [],
      filters: {},
      hasClassroom: true,
      lessons: { total: 0 },
    })
    const alone = await teacherOf([svt])
    expect((await alone.get("/api/courses")).json).toMatchObject({ hasClassroom: false, lessons: { total: 0 } })
  }),
)

it(
  "l'élève lit une leçon : ses cases, la fiche de révision, sans brouillon, statut, réponse ni identifiant",
  inRollback(async () => {
    const { genetique } = await programme()
    const meiose = await createEssential(genetique, { name: "La méiose", sheet: { remember: "Deux divisions." } })
    await exerciseOf(meiose, { title: "Premier" })
    await createEssential(genetique, { name: "Fiche en brouillon", status: "draft" })
    const bare = await createEssential(genetique, { name: "Réciproque" })
    const { json, text } = await (await signInStudentFor(genetique)).get<CourseModel>(page(genetique))
    expect(json).toEqual({
      view: "student",
      course: {
        slug: "genetique-et-evolution",
        name: "Génétique et évolution",
        subtitle: "Du gène à l'espèce",
        levelName: "Tle",
        seriesName: "D",
        materialName: "SVT",
        materialSlug: "svt",
      },
      hasRevision: true,
      prepare: {
        interros: [{ domId: "notion-la-meiose", kind: "notion", number: 1, title: "La méiose", total: 1, passed: 0, questions: 2 }],
        devoirs: [],
        bare: [{ essentialSlug: bare.slug, title: "Réciproque" }],
      },
    })
    expect(text).not.toMatch(/"id"|status|Proposition|correct/)
  }),
)

it(
  "l'enseignant lit la leçon sans action ni compte d'assignation, à tout niveau de sa matière",
  inRollback(async () => {
    const { genetique, seconde, svt } = await programme()
    const teacher = await teacherOf([svt], [genetique])
    const classroom = await db().selectFrom("teacher_classrooms").select("classroom_id as id").executeTakeFirstOrThrow()
    const exercise = await exerciseOf(await createEssential(genetique, { name: "La méiose" }))
    await assign(classroom, exercise, teacher.user)
    const subject = await createSubject(genetique, "Sujet 1 · Fractions", "Fractions")
    await lessonWide(genetique, { subject_id: subject.id })
    const { json, text } = await teacher.get<CourseModel>(page(genetique))
    expect(json).toMatchObject({
      view: "teacher",
      courseSlug: "genetique-et-evolution",
      materialSlug: "svt",
      lesson: { classroomName: null, gaps: null, hasRevision: false, prepare: { interros: [{ total: 1 }], devoirs: [{ total: 1 }] } },
    })
    expect(text).not.toMatch(/assigned|passed|status|"id"/)
    expect((await teacher.get(page(await createCourse({ level: seconde, material: svt })))).status).toBe(200)
  }),
)

it(
  "l'équipe lit un brouillon et ses notions avec leur statut ; la direction lit une leçon publiée sans statut",
  inRollback(async () => {
    const { genetique, draft } = await programme()
    await createEssential(draft, { name: "Fiche en brouillon", status: "draft", sheet: { remember: "À relire." } })
    const team = await signInAs("team")
    const { json, text } = await team.get<CourseModel>(page(draft))
    expect(json).toMatchObject({ view: "staff", status: "draft", course: { materialCategory: "science" } })
    expect(text).toContain("Fiche en brouillon")
    expect(text).not.toContain('"id"')
    expect((await (await signInAs("school_admin")).get(page(genetique))).json).toMatchObject({
      view: "staff",
      status: null,
      revision: null,
    })
  }),
)

it(
  "CA-04, CA-12, B-046 : brouillon, archivée, inconnue, autre niveau ou autre matière : 404 pour la leçon et sa fiche, sans son nom",
  inRollback(async () => {
    const { genetique, draft, archived, seconde, svt } = await programme()
    const elsewhere = await createCourse({ name: "Autre niveau", level: seconde, material: svt })
    const student = await signInStudentFor(genetique)
    const draftStudent = await signInStudentFor(draft)
    const own = await teacherOf([svt])
    const cases = [
      ...[draft, archived, elsewhere, { slug: "inconnu" }].map((course) => [student, course] as const),
      ...[draft, archived].map((course) => [draftStudent, course] as const),
      ...[draft, archived].map((course) => [own, course] as const),
      [await teacherOf([await createMaterial("Matière étrangère")]), genetique],
      [await teacherOf([]), genetique],
    ] as const
    for (const [client, course] of cases)
      for (const path of [page(course), fiche(course)]) {
        const { status, text } = await client.get(path)
        expect({ path, status }).toEqual({ path, status: 404 })
        if ("name" in course) expect(text).not.toContain((course as CourseRow).name)
      }
    expect(await readIds()).toEqual([])
  }),
)

it(
  "CA-12 : la fiche a sa page pour l'élève et l'enseignant ; les autres vont à la leçon, qui la porte",
  inRollback(async () => {
    const { genetique, svt } = await programme()
    const meiose = await createEssential(genetique, { name: "La méiose", sheet: { remember: "Deux divisions <script>alert(2)</script>" } })
    const student = await signInStudentFor(genetique)
    const get = async (query = "") => (await student.get<CourseSheetModel>(`${fiche(genetique)}${query}`)).json
    const lesson = "/courses/genetique-et-evolution"
    const sheet = await get()
    expect(sheet).toMatchObject({ name: "Génétique et évolution", backHref: lesson })
    expect(JSON.stringify(sheet.revision)).toContain(meiose.slug)
    for (const [query, backHref] of [
      ["?from=revision_sheets", "/student/fiches"],
      ["?from=revision_sheets&page=2", "/student/fiches?page=2"],
      ["?from=revision_sheets&page=0", "/student/fiches"],
      ["?from=ailleurs&page=2", lesson],
    ])
      expect((await get(query)).backHref).toBe(backHref)

    const teacher = await teacherOf([svt])
    expect((await teacher.get(`${fiche(genetique)}?from=revision_sheets`)).json).toMatchObject({ backHref: lesson })
    for (const role of ["team", "school_admin"] as const)
      expect((await (await signInAs(role)).get(fiche(genetique))).json).toEqual({ redirect: `${lesson}#fiche-de-revision` })

    const empty = await createCourse({ name: "Cours vide", level: { id: genetique.level_id }, material: svt })
    expect((await student.get(fiche(empty))).json).toMatchObject({ revision: null })
  }),
)

it(
  "ouvrir la leçon retient la lecture de ses notions publiées, une par notion ; un préchargement ou un autre rôle, non",
  inRollback(async () => {
    const { genetique } = await programme()
    const first = await createEssential(genetique, { name: "Énoncé" })
    const second = await createEssential(genetique, { name: "Réciproque" })
    for (const status of ["draft", "archived"]) await createEssential(genetique, { status })
    await (await signInAs("team")).get(page(genetique))
    await (await teacherOf([{ id: genetique.material_id }])).get(page(genetique))
    const student = await signInStudentFor(genetique)
    await student.get(page(genetique), { headers: { "X-Sec-Purpose": "prefetch" } })
    expect(await readIds()).toEqual([])

    await student.get(page(genetique))
    await db()
      .updateTable("essential_reads")
      .set({ first_read_at: hoursAgo(1), last_read_at: hoursAgo(1) })
      .execute()
    await student.get(page(genetique))
    expect(await readIds()).toEqual([first.id, second.id])
    for (const row of await db().selectFrom("essential_reads").selectAll().execute())
      expect(row.last_read_at?.getTime()).toBeGreaterThan(row.first_read_at?.getTime() ?? 0)
  }),
)

it(
  "une notion supprimée pendant la lecture est passée ; une panne du stockage est signalée : la page s'affiche quand même",
  inRollback(async () => {
    const { genetique } = await programme()
    const gone = await createEssential(genetique, { name: "Énoncé" })
    const kept = await createEssential(genetique, { name: "Réciproque" })
    const student = await signInStudentFor(genetique)
    const find = EssentialRepository.prototype.findBySlug
    const vanishing = vi.spyOn(EssentialRepository.prototype, "findBySlug").mockImplementation(function (this: EssentialRepository, key) {
      return key.slug === gone.slug ? Promise.resolve(null) : find.call(this, key)
    })
    expect((await student.get(page(genetique))).status).toBe(200)
    expect(await readIds()).toEqual([kept.id])
    vanishing.mockRestore()

    const outage = Object.assign(new Error("base injoignable"), { code: "ECONNREFUSED" })
    const record = vi.spyOn(EssentialReadRepository.prototype, "record").mockRejectedValue(outage)
    const report = vi.spyOn(errorReporter, "report").mockImplementation(() => undefined)
    expect((await student.get(page(genetique))).status).toBe(200)
    expect(report).toHaveBeenCalled()
    record.mockRestore()
    report.mockRestore()
  }),
)
