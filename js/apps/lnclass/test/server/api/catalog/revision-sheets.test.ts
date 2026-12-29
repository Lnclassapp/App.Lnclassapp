import { inRollback } from "@lnclass/db/testing"
import { expect, it, vi } from "vitest"
import type { RevisionSheetsModel } from "#contracts/catalog/revision-sheets.ts"
import revisionSheets from "#server/api/catalog/revision-sheets.routes.ts"
import { CourseCatalogQuery } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import {
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSeries,
  linkLevelSeries,
  revisionSheet,
} from "../../../catalog/queries/support.ts"
import { expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { signInStudentFor } from "./revision-support.ts"

withDatabase()
testApp(revisionSheets)
const PATH = "/api/student/fiches"
const sheet = revisionSheet()

it(
  "réservée aux élèves",
  inRollback(() => expectRights(`GET ${PATH}`, { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })),
)

it(
  "les leçons publiées du niveau et de la série de l'élève qui ont une fiche publiée, avec ce que la page montre seulement",
  inRollback(async () => {
    const [level, series, material] = [await createLevel("Tle test"), await createSeries("D"), await createMaterial("Chimie")]
    await linkLevelSeries(level, series)
    const mine = await createCourse({ name: "Limites", level, series, material })
    await createEssential(mine, { sheet })
    const common = await createCourse({ name: "Pour toutes les séries", level, material })
    await createEssential(common, { sheet })
    // Ni une autre série ou un autre niveau, ni un brouillon, ni une leçon sans fiche.
    const hidden = [
      await createCourse({ level, series: await createSeries("C"), material }),
      await createCourse({ material }),
      await createCourse({ level, material, status: "draft" }),
    ]
    for (const course of hidden) await createEssential(course, { sheet })
    await createEssential(await createCourse({ level, material }), { sheet, status: "draft" })
    await createEssential(await createCourse({ level, material }))

    const { json } = await (await signInStudentFor(mine)).get<RevisionSheetsModel>(PATH)
    expect(json).toMatchObject({ page: 1, pages: 1 })
    expect(json.sheets.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([
      { slug: mine.slug, name: "Limites", levelName: "Tle test", seriesName: "D", materialName: "Chimie" },
      { slug: common.slug, name: "Pour toutes les séries", levelName: "Tle test", seriesName: null, materialName: "Chimie" },
    ])
  }),
)

it(
  "la liste vide, puis la page demandée",
  inRollback(async () => {
    const course = await createCourse()
    const student = await signInStudentFor(course)
    expect((await student.get(PATH)).json).toEqual({ sheets: [], page: 1, pages: 1 })

    const sizes: { PER_PAGE: number } = CourseCatalogQuery
    vi.spyOn(sizes, "PER_PAGE", "get").mockReturnValue(1)
    const other = await createCourse({ name: "Zèbres", level: { id: course.level_id }, material: { id: course.material_id } })
    for (const { id } of [course, other]) await createEssential({ id }, { sheet })
    const pages = [1, 2].map(async (page) => (await student.get<RevisionSheetsModel>(`${PATH}?page=${page}`)).json)
    const [first, second] = await Promise.all(pages)
    expect([first?.page, first?.pages, second?.page]).toEqual([1, 2, 2])
    expect([first, second].map((model) => model?.sheets.map(({ slug }) => slug))).toEqual([[course.slug], [other.slug]])
    vi.restoreAllMocks()
  }),
)
