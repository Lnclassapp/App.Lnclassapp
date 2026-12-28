import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { CourseCatalogQuery } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import {
  actor,
  audienceOf,
  type CourseRow,
  countQueries,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  createStudent,
  daysAgo,
  defined,
  hoursAgo,
  slugs,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

type Filters = Omit<Parameters<CourseCatalogQuery["call"]>[0], "actor">
type Setup = Awaited<ReturnType<typeof setup>>
const PROGRESSION = "Progression DPFC 2026-2027"

async function setup() {
  const tle = await createLevel("Tle", 7)
  const seconde = await createLevel("2nde", 5)
  const svt = await createMaterial("SVT", { category: "science" })
  const philo = await createMaterial("Philosophie", { category: "literature" })
  const d = await createSeries("D")
  return {
    tle,
    seconde,
    svt,
    philo,
    d,
    genetique: await createCourse({ name: "Génétique et évolution", subtitle: "Du gène à l'espèce", level: tle, series: d, material: svt }),
    cellule: await createCourse({ name: "La cellule", level: seconde, material: svt }),
    conscience: await createCourse({ name: "La conscience", level: tle, material: philo }),
    brouillon: await createCourse({ name: "Brouillon", level: tle, material: svt, status: "draft" }),
    archive: await createCourse({ name: "Archivé", level: tle, material: svt, status: "archived" }),
  }
}
const withCatalog = (check: (context: Setup) => Promise<void>) => inRollback(async () => check(await setup()))
const page = (role: string, filters: Filters = {}, userId = 1) => new CourseCatalogQuery().call({ actor: actor(role, userId), ...filters })
const catalog = async (role: string, filters: Filters = {}, userId = 1) => (await page(role, filters, userId)).rows
const read = async (student: { id: number }, essential: { id: number }, at = new Date()) =>
  create("essential_reads", { student_id: student.id, essential_id: essential.id, first_read_at: at, last_read_at: at })
const gap = (student: { id: number }, essential: { id: number }, status = "pending") =>
  create("knowledge_gaps", { student_id: student.id, essential_id: essential.id, status })
const progressOf = async (course: CourseRow, student: { id: number }) => {
  const { progress, resumeEssentialSlug } = defined((await catalog("student", {}, student.id)).find(({ slug }) => slug === course.slug))
  return [progress, resumeEssentialSlug]
}

describe("qui lit quoi, dans quel ordre", () => {
  test(
    "enseignant et établissement : les publiés, par matière, niveau et nom",
    withCatalog(async ({ conscience, cellule, genetique }) => {
      for (const role of ["teacher", "school_admin"]) expect(slugs(await catalog(role))).toEqual(slugs([conscience, cellule, genetique]))
    }),
  )

  test(
    "CA-1 : l'élève, les publiés, par rang de la matière, puis nom du cours",
    withCatalog(async ({ conscience, cellule, genetique }) => {
      expect(slugs(await catalog("student"))).toEqual(slugs([genetique, cellule, conscience]))
    }),
  )

  test(
    "CA-17 : une matière sans rang vient après, par nom ; deux rangs égaux se départagent par nom",
    withCatalog(async (context) => {
      const { tle, genetique, cellule, conscience } = context
      const anglais = await createCourse({ name: "Anglais 1", level: tle, material: await createMaterial("Anglais") })
      const allemand = await createCourse({ name: "Allemand 1", level: tle, material: await createMaterial("Allemand") })
      const histoire = await createCourse({ name: "Z histoire", level: tle, material: await createMaterial("Histoire", { position: 3 }) })
      expect(slugs(await catalog("student"))).toEqual(slugs([histoire, genetique, cellule, conscience, allemand, anglais]))
    }),
  )

  test(
    "l'équipe voit aussi les brouillons et les archivés, avec leur statut",
    withCatalog(async (context) => {
      const { conscience, cellule, archive, brouillon, genetique } = context
      const rows = await catalog("team")
      expect(slugs(rows)).toEqual(slugs([conscience, cellule, archive, brouillon, genetique]))
      expect(rows.map(({ status }) => status)).toEqual(["published", "published", "archived", "draft", "published"])
    }),
  )

  test(
    "chaque ligne porte ce que montre la carte",
    withCatalog(async ({ genetique, cellule }) => {
      const rows = await catalog("student")
      expect(rows.find(({ slug }) => slug === genetique.slug)).toEqual({
        slug: "genetique-et-evolution",
        name: "Génétique et évolution",
        subtitle: "Du gène à l'espèce",
        levelName: "Tle",
        seriesName: "D",
        materialName: "SVT",
        materialCategory: "science",
        materialSlug: "svt",
        materialPosition: 3,
        status: "published",
        progress: "new",
        resumeEssentialSlug: null,
        essentials: [],
      })
      expect(rows.find(({ slug }) => slug === cellule.slug)?.seriesName).toBeNull()
    }),
  )

  test(
    "hors élève, la page n'a pas de comptes par matière",
    withCatalog(async () => {
      expect(await page("teacher")).toMatchObject({ materialCounts: {}, totalCount: 3 })
    }),
  )

  test(
    "CA-N1, CA-1, CA-2 : les leçons suivent leur numéro (1, 2, 10), puis le nom, pour chaque rôle",
    withCatalog(async (context) => {
      const { philo, svt, tle, conscience, genetique } = context
      const lesson = (name: string, number: number, material = philo) =>
        createCourse({ name, level: tle, material, subtitle: `Leçon ${number} · ${PROGRESSION}` })
      const suites = await lesson("Suites", 10)
      const derivees = await lesson("Dérivées", 2)
      const limites = await lesson("Limites", 1)
      const sans = await createCourse({ name: "Annexe", level: tle, material: philo })
      const expected = slugs([limites, derivees, suites, sans, conscience])
      for (const role of ["teacher", "team", "student"]) {
        expect(slugs(await catalog(role, { material: philo.slug, level: tle.slug }))).toEqual(expected)
      }
      expect(slugs(await catalog("student", { material: philo.slug, withEssentials: true }))).toEqual(expected)

      const [dix, deux] = [await lesson("Alpha SVT", 10, svt), await lesson("Zeta SVT", 2, svt)]
      const grouped = await catalog("teacher", { materialIds: [svt.id, philo.id], groupByMaterial: true, level: tle.slug })
      expect(slugs(grouped)).toEqual([...slugs([deux, dix, genetique]), ...expected])
    }),
  )
})

describe("avancement de l'élève", () => {
  test(
    "CA-6, CA-7, CA-8 : rien lu, new ; une fiche lue, started ; toutes lues, done ; jamais celles d'un autre",
    withCatalog(async ({ cellule }) => {
      const student = await createStudent()
      const first = await createEssential(cellule, { name: "La membrane" })
      const second = await createEssential(cellule, { name: "Le noyau" })
      await createEssential(cellule, { status: "draft" })
      expect(await progressOf(cellule, student)).toEqual(["new", null])

      await read(student, second)
      expect(await progressOf(cellule, student)).toEqual(["started", second.slug])
      await read(student, first, hoursAgo(1))
      expect(await progressOf(cellule, student)).toEqual(["done", null])
      expect(await progressOf(cellule, await createStudent())).toEqual(["new", null])
    }),
  )

  test(
    "CA-7 : « Reprendre » rouvre la fiche publiée lue en dernier",
    withCatalog(async ({ cellule }) => {
      const student = await createStudent()
      const [first, second] = [await createEssential(cellule), await createEssential(cellule)]
      await createEssential(cellule)
      await read(student, second, daysAgo(2))
      await read(student, first, hoursAgo(1))
      expect(await progressOf(cellule, student)).toEqual(["started", first.slug])
    }),
  )

  test(
    "CA-9 : une fiche publiée après que l'élève a tout lu le fait repasser à started",
    withCatalog(async ({ cellule }) => {
      const student = await createStudent()
      const essential = await createEssential(cellule)
      await read(student, essential)
      expect(await progressOf(cellule, student)).toEqual(["done", null])
      await createEssential(cellule)
      expect(await progressOf(cellule, student)).toEqual(["started", essential.slug])
    }),
  )

  test(
    "CA-10 : la dernière fiche ouverte dépubliée, « Reprendre » ouvre la première publiée non lue",
    withCatalog(async ({ cellule }) => {
      const student = await createStudent()
      const [first, unread] = [await createEssential(cellule), await createEssential(cellule)]
      const withdrawn = await createEssential(cellule, { status: "archived" })
      await createEssential(cellule)
      await read(student, first, daysAgo(2))
      await read(student, withdrawn, hoursAgo(1))
      expect(await progressOf(cellule, student)).toEqual(["started", unread.slug])
    }),
  )

  test(
    "un cours sans fiche publiée reste new, même si une fiche dépubliée a été lue",
    withCatalog(async ({ cellule, genetique }) => {
      const student = await createStudent()
      await read(student, await createEssential(cellule, { status: "draft" }))
      expect(await progressOf(cellule, student)).toEqual(["new", null])
      expect(await progressOf(genetique, student)).toEqual(["new", null])
    }),
  )
})

describe("fiches des cartes", () => {
  test(
    "CA-N1 : l'enseignant reçoit les fiches publiées, par position ; les autres rôles, aucune",
    withCatalog(async ({ genetique, cellule }) => {
      const second = await createEssential(genetique, { name: "Seconde fiche", position: 2 })
      const first = await createEssential(genetique, { name: "Première fiche", position: 1 })
      await createEssential(genetique, { position: 3, status: "draft" })
      await createEssential(genetique, { position: 4, status: "archived" })

      const rows = await catalog("teacher")
      expect(rows.find(({ slug }) => slug === genetique.slug)?.essentials).toEqual([
        { slug: first.slug, name: "Première fiche", review: false },
        { slug: second.slug, name: "Seconde fiche", review: false },
      ])
      expect(rows.find(({ slug }) => slug === cellule.slug)?.essentials).toEqual([])
      for (const role of ["team", "school_admin", "student"]) {
        expect((await catalog(role)).flatMap(({ essentials }) => essentials)).toEqual([])
      }
    }),
  )

  test(
    "CA-E14 : avec withEssentials, les fiches publiées, « à revoir » pour cet élève et une lacune en attente",
    withCatalog(async (context) => {
      const { cellule, conscience, genetique } = context
      const student = await createStudent()
      const first = await createEssential(cellule, { name: "La membrane" })
      const second = await createEssential(cellule, { name: "Le noyau" })
      await createEssential(cellule, { status: "draft" })
      await gap(student, second)
      await gap(await createStudent(), first)
      await gap(student, await createEssential(conscience), "remediated")

      const rows = await catalog("student", { withEssentials: true }, student.id)
      const essentialsOf = (course: CourseRow) => rows.find(({ slug }) => slug === course.slug)?.essentials
      expect(essentialsOf(cellule)).toEqual([
        { slug: first.slug, name: "La membrane", review: false },
        { slug: second.slug, name: "Le noyau", review: true },
      ])
      expect(essentialsOf(genetique)).toEqual([])
      expect(essentialsOf(conscience)?.map(({ review }) => review)).toEqual([false])
    }),
  )
})

describe("nombre de requêtes", () => {
  test(
    "équipe 2, enseignant 3, élève 3, avec fiches 4, recherche vide 2, quel que soit le nombre de cours",
    withCatalog(async ({ tle, svt }) => {
      const student = await createStudent()
      for (let index = 0; index < 4; index++) {
        const essential = await createEssential(await createCourse({ level: tle, material: svt }))
        await read(student, essential)
        await gap(student, essential)
      }
      expect(await countQueries(() => catalog("team", { level: "tle", series: "d" }))).toBe(2)
      expect(await countQueries(() => catalog("teacher"))).toBe(3)
      expect(await countQueries(() => catalog("student", {}, student.id))).toBe(3)
      expect(await countQueries(() => catalog("student", { withEssentials: true }, student.id))).toBe(4)
      expect(await countQueries(() => catalog("student", { search: "zzz" }))).toBeLessThanOrEqual(2)
    }),
  )
})

describe("pages et comptes", () => {
  const more = async ({ seconde, svt }: Setup) => {
    for (let index = 0; index < 26; index++)
      await createCourse({ name: `Cours ${String(index).padStart(2, "0")}`, level: seconde, material: svt })
  }

  test(
    "CA-15 : les comptes par matière portent sur toute la recherche, et le total en est la somme",
    withCatalog(async (context) => {
      await more(context)
      const first = await page("student")
      expect(first).toMatchObject({ materialCounts: { svt: 28, philosophie: 1 }, totalCount: 29, pages: 2 })
      expect(first.rows).toHaveLength(24)
      expect((await page("student", { search: "cellule" })).materialCounts).toEqual({ svt: 1 })
      expect((await page("student", { search: "zzz" })).materialCounts).toEqual({})
    }),
  )

  test(
    "des pages de 24 cartes, dans le même ordre ; hors bornes ou forgée, la plus proche",
    withCatalog(async (context) => {
      await more(context)
      const [first, second] = [await page("team"), await page("team", { page: 2 })]
      expect([first.totalCount, first.page, second.page, second.pages]).toEqual([31, 1, 2, 2])
      expect([first.rows.length, second.rows.length]).toEqual([24, 7])
      expect(new Set(slugs([...first.rows, ...second.rows])).size).toBe(31)
      for (const [asked, found] of [
        ["99", 2],
        ["2abc", 2],
        ["-3", 1],
        ["abc", 1],
        ["", 1],
        [["2"], 1],
        [null, 1],
      ] as const) {
        expect((await page("team", { page: asked })).page).toBe(found)
      }
      expect(await page("team", { material: "inconnue" })).toMatchObject({ pages: 1, totalCount: 0 })
    }),
  )

  test(
    "perPage élargit la page : l'enseignant lit toutes les leçons de sa matière d'un coup",
    withCatalog(async (context) => {
      await more(context)
      const wide = await page("teacher", { materialIds: [context.svt.id], perPage: CourseCatalogQuery.TEACHER_PER_PAGE })
      expect([wide.pages, wide.rows.length, wide.totalCount]).toEqual([1, 28, 28])
    }),
  )
})

describe("portée d'un enseignant ou d'un élève", () => {
  test(
    "materialIds restreint à ses matières ; avec son audience, à ses niveaux seulement",
    withCatalog(async ({ svt, tle, d, cellule, genetique }) => {
      const materialIds = [svt.id]
      expect(slugs(await catalog("teacher", { materialIds }))).toEqual(slugs([cellule, genetique]))
      expect(slugs(await catalog("teacher", { materialIds, audience: audienceOf([tle.id, d.id]) }))).toEqual([genetique.slug])
      expect(await catalog("teacher", { materialIds, audience: audienceOf() })).toEqual([])
      expect(await catalog("teacher", { materialIds: [] })).toEqual([])
    }),
  )

  test(
    "deux matières : rangées et comptées par matière ; un filtre hors d'elles ne donne rien",
    withCatalog(async ({ svt, philo }) => {
      const both = await page("teacher", { materialIds: [svt.id, philo.id], groupByMaterial: true })
      expect(both).toMatchObject({ totalCount: 3, materialCounts: { svt: 2, philosophie: 1 } })
      expect(both.rows.map(({ materialSlug }) => materialSlug)).toEqual(["svt", "svt", "philosophie"])
      expect(await catalog("teacher", { materialIds: [svt.id], material: "philosophie" })).toEqual([])
      expect((await page("teacher", { materialIds: [svt.id] })).materialCounts).toEqual({})
    }),
  )

  test(
    "l'audience d'un élève de Tle D : Tle D et Tle sans série, ni Tle C, ni un autre niveau ; sans classe, rien",
    withCatalog(async (context) => {
      const { tle, svt, d, genetique, conscience, cellule } = context
      await createCourse({ name: "Mécanique", level: tle, material: svt, series: await createSeries("C") })
      const audience = audienceOf([tle.id, d.id])
      expect(slugs(await catalog("student", { audience }))).toEqual(slugs([genetique, conscience]))
      expect(await catalog("student", { audience: audienceOf() })).toEqual([])
      expect(slugs(await catalog("student"))).toContain(cellule.slug)
      // La série restreint l'audience, sans jamais l'élargir.
      expect(slugs(await catalog("student", { level: "tle", series: "c", audience }))).toEqual([conscience.slug])
    }),
  )

  test(
    "CA-E15, CA-3 : studentMaterials rend les matières publiées de l'audience, dans l'ordre du programme",
    withCatalog(async ({ tle, d, philo }) => {
      await createCourse({ level: await createLevel(), material: await createMaterial("Anglais") })
      await createCourse({ level: tle, material: await createMaterial("Allemand"), status: "draft" })
      await createCourse({ name: "Alpha", subtitle: "Leçon 1 · Progression", level: tle, material: philo })
      expect(await new CourseCatalogQuery().studentMaterials({ audience: audienceOf([tle.id, d.id]) })).toEqual([
        { slug: "svt", name: "SVT" },
        { slug: "philosophie", name: "Philosophie" },
      ])
      expect(await new CourseCatalogQuery().studentMaterials({ audience: audienceOf() })).toEqual([])
    }),
  )
})

describe("filtres", () => {
  test(
    "matière et niveau se combinent, par slug ; vides, ils sont ignorés ; inconnus, rien",
    withCatalog(async ({ genetique, cellule, conscience }) => {
      expect(slugs(await catalog("student", { material: "svt" }))).toEqual(slugs([genetique, cellule]))
      expect(slugs(await catalog("student", { level: "tle" }))).toEqual(slugs([genetique, conscience]))
      expect(slugs(await catalog("student", { level: "tle", material: "svt" }))).toEqual([genetique.slug])
      expect(await catalog("student", { level: "", material: null })).toHaveLength(3)
      expect(await catalog("student", { material: "inconnue" })).toEqual([])
    }),
  )

  test(
    "la recherche : le nom seul, sans casse ni accents, combinée aux filtres et à la règle de statut",
    withCatalog(async (context) => {
      const { seconde, genetique, cellule, brouillon } = context
      const maths = await createCourse({ name: "Mathématiques 3e", level: seconde, material: await createMaterial("Maths") })
      for (const [role, filters, expected] of [
        ["student", { search: "mathematiques" }, [maths]],
        ["student", { search: "  MATHÉ  " }, [maths]],
        ["student", { search: "GENETIQUE" }, [genetique]],
        ["student", { search: "cellule", material: "svt" }, [cellule]],
        ["student", { search: "cellule", level: "tle" }, []],
        ["student", { search: "gène à l'espèce" }, []],
        ["student", { search: "Brouillon" }, []],
        ["student", { search: "%" }, []],
        ["team", { search: "brouillon" }, [brouillon]],
      ] as [string, Filters, CourseRow[]][]) {
        expect(slugs(await catalog(role, filters))).toEqual(slugs(expected))
      }
      for (const search of ["", null]) expect(await catalog("student", { search })).toHaveLength(4)
    }),
  )

  test(
    "avec un niveau, la série garde ses cours et ceux sans série ; une série inconnue, aucun ; sans niveau, elle est ignorée",
    withCatalog(async (context) => {
      const { tle, seconde, svt, d, conscience, genetique } = context
      const mecanique = await createCourse({ name: "Mécanique", level: tle, material: svt, series: await createSeries("C") })
      await createCourse({ name: "Ondes", level: seconde, material: svt, series: d })
      for (const [filters, expected] of [
        [{ series: "d" }, [conscience, genetique]],
        [{ series: "c" }, [conscience, mecanique]],
        [{ series: "d", material: "svt" }, [genetique]],
        [{ series: "" }, [conscience, genetique, mecanique]],
        [{ series: "inconnue" }, []],
      ] as [Filters, CourseRow[]][]) {
        expect(slugs(await catalog("teacher", { level: "tle", ...filters }))).toEqual(slugs(expected))
      }
      expect(await catalog("teacher", { series: "d" })).toHaveLength(5)
      expect(await catalog("teacher", { level: "", series: "inconnue" })).toHaveLength(5)
    }),
  )
})
