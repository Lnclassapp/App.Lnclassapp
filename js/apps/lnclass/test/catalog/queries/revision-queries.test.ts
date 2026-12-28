import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Figure } from "@lnclass/domain/catalog/entities/figure"
import { NotionSheet } from "@lnclass/domain/catalog/entities/notion-sheet"
import { RevisionPreview } from "@lnclass/domain/catalog/entities/revision-preview"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { RevisionCampaignsQuery } from "#server/infrastructure/catalog/queries/revision-campaigns-query.ts"
import { RevisionSheetQuery } from "#server/infrastructure/catalog/queries/revision-sheet-query.ts"
import { RevisionShortPathConstraint } from "#server/infrastructure/catalog/queries/revision-short-path-constraint.ts"
import {
  actor,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  defined,
  now,
  revisionFigure,
  revisionSheet,
} from "./support.ts"

let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())

describe("RevisionSheetQuery", () => {
  const EXPLANATION = "On applique la méthode de la notion pas à pas, puis on vérifie le résultat obtenu."
  const lesson = (given: Parameters<typeof createCourse>[0] = {}) =>
    createCourse({ name: "Racines carrées", subtitle: "Calculer et simplifier", figures: [revisionFigure], ...given })
  const notion = (course: { id: number }, name: string, given: Parameters<typeof createEssential>[1] = {}) =>
    createEssential(course, { name, sheet: revisionSheet(), ...given })
  const practised = (course: { id: number }, ...questions: Record<string, unknown>[]) => {
    const explained = questions.map((question) => ({ explanation: EXPLANATION, ...question }))
    return notion(course, "Avec entraînement", {
      sheet: revisionSheet({ practice: { statement: "Dans le triangle ABC, (MN) est parallèle à (BC).", questions: explained } }),
    })
  }
  const call = (courseSlug: string, role: string | null = null, essentialId: number | null = null) =>
    new RevisionSheetQuery().call({ courseSlug, actor: role ? actor(role) : null, essentialId })
  const sheetOf = async (courseSlug: string, role: string | null = null) => {
    const revision = await call(courseSlug, role)
    return { ...defined(revision.sheet), cut: revision.cut }
  }
  const names = (rows: { name: string }[]) => rows.map(({ name }) => name)
  const numeric = {
    content: "AN (cm) = ___",
    question_type: "numeric",
    unit: "cm",
    tolerance: 0.01,
    answers: [{ content: "4,8", correct: true, blank: 0 }],
  }
  const choice = {
    content: "Quelle est la racine carrée de 49 ?",
    question_type: "single_choice",
    answers: [
      { content: "7", correct: true },
      { content: "8", correct: false },
      { content: "6", correct: false },
    ],
  }

  test(
    "les notions publiées dans l'ordre, avec leur fiche, leur figure, le thème, l'en-tête et la coupe",
    inRollback(async () => {
      const [level, material] = [await createLevel("3ème"), await createMaterial("Mathématiques")]
      const { slug } = await lesson({ sheet_theme: "teal", level, material }).then(async (course) => {
        await notion(course, "Seconde", { position: 2 })
        await notion(course, "Première", { position: 1, sheet: revisionSheet({ figure_key: "triangle-thales" }) })
        await notion(course, "Brouillon", { position: 3, status: "draft" })
        return course
      })

      const { notions, cut, ...header } = await sheetOf(slug)
      expect(header).toEqual({
        courseSlug: slug,
        name: "Racines carrées",
        subtitle: "Calculer et simplifier",
        theme: "teal",
        material: "Mathématiques",
        level: "3ème",
      })
      expect(names(notions)).toEqual(["Première", "Seconde"])
      const [first, second] = [defined(notions[0]), defined(notions[1])]
      expect(first).toMatchObject({ anchor: "notion-premiere", status: "published", practice: null })
      expect(first.sheet).toBeInstanceOf(NotionSheet)
      expect(first.sheet.methodSteps).toHaveLength(3)
      expect(first.figure).toBeInstanceOf(Figure)
      expect(first.figure?.key).toBe("triangle-thales")
      expect(second.figure).toBeNull()
      expect(cut?.isRest(0, RevisionPreview.PITFALL)).toBe(false)
      expect(cut?.isRest(1, RevisionPreview.METHOD)).toBe(true)
    }),
  )

  test(
    "l'équipe lit aussi les brouillons, jamais les archivées ; un élève, les publiées",
    inRollback(async () => {
      const { slug } = await lesson({ status: "draft" }).then(async (course) => {
        await notion(course, "Brouillon", { status: "draft" })
        await notion(course, "Publiée")
        await notion(course, "Archivée", { status: "archived" })
        return course
      })
      expect(names((await sheetOf(slug, "team")).notions)).toEqual(["Brouillon", "Publiée"])
      expect(names((await sheetOf(slug, "student")).notions)).toEqual(["Publiée"])
    }),
  )

  test(
    "essentialId ne garde que cette notion, si elle est lisible",
    inRollback(async () => {
      const course = await lesson()
      const only = await notion(course, "Seule")
      await notion(course, "Autre")
      const draft = await notion(course, "Brouillon", { status: "draft" })
      expect(names(defined((await call(course.slug, null, only.id)).sheet).notions)).toEqual(["Seule"])
      expect(await call(course.slug, null, draft.id)).toEqual(RevisionSheetQuery.EMPTY)
    }),
  )

  test(
    "une figure inconnue de la leçon : pas de figure ; une notion sans fiche ou une leçon inconnue : vide",
    inRollback(async () => {
      const course = await lesson({ figures: [] })
      await notion(course, "Sans figure", { sheet: revisionSheet({ figure_key: "triangle-thales" }) })
      expect((await sheetOf(course.slug)).notions[0]?.figure).toBeNull()

      const old = await lesson()
      await createEssential(old, { name: "Ancienne" })
      for (const slug of [old.slug, "inconnue"]) expect(await call(slug)).toEqual({ kind: "empty", sheet: null, cut: null })
    }),
  )

  test(
    "l'entraînement est rendu sans correction, sans explication et sans valeur attendue",
    inRollback(async () => {
      const course = await lesson()
      await practised(course, numeric, choice)
      const questions = defined((await sheetOf(course.slug)).notions[0]?.practice).questions
      expect(questions.map(({ explanation }) => explanation)).toEqual([null, null])
      expect(questions[0]?.answers).toEqual([])
      expect(questions[1]?.answers.map(({ correct }) => correct)).toEqual([null, null, null])
      expect(questions[1]?.answers.map(({ content }) => content).toSorted()).toEqual(["6", "7", "8"])
    }),
  )

  test(
    "les propositions d'un ordre ou d'un relier sont mélangées, jamais dans l'ordre de la solution",
    inRollback(async () => {
      const course = await lesson()
      const steps = ["Décomposer", "Séparer", "Calculer"]
      await practised(
        course,
        { content: "Remets les étapes dans l'ordre.", question_type: "ordering", answers: steps.map((content) => ({ content })) },
        {
          content: "Relie.",
          question_type: "matching",
          answers: [
            ["racine de 9", "3"],
            ["racine de 16", "4"],
            ["racine de 25", "5"],
          ].map(([content, match]) => ({ content, match })),
        },
      )
      const [ordering, matching] = defined((await sheetOf(course.slug)).notions[0]?.practice).questions
      expect(ordering?.answers.map(({ content }) => content)).not.toEqual(steps)
      expect(ordering?.answers.map(({ content }) => content).toSorted()).toEqual(steps.toSorted())
      expect(matching?.answers.map(({ matchContent }) => matchContent)).not.toEqual(["3", "4", "5"])
    }),
  )

  test(
    "la coupe des 50 mots : une notion courte n'en a pas, entraînement compris ; une fiche longue la porte",
    inRollback(async () => {
      const short = await lesson()
      await practised(short, numeric, choice)
      expect((await sheetOf(short.slug)).cut).toBeNull()

      const long = await lesson()
      await notion(long, "Longue", { sheet: revisionSheet({ remember: "mot ".repeat(60).trim() }) })
      await notion(long, "Autre")
      const cut = defined((await sheetOf(long.slug)).cut)
      expect([cut.isCut, cut.isRest(0, RevisionPreview.METHOD), cut.isRest(1)]).toEqual([true, true, true])
    }),
  )
})

describe("campagnes de fiche invitée", () => {
  const campaign = (short_path: string, status: string, essential_id: number | null) =>
    create("revision_campaigns", { short_path, status, essential_id, published_at: status === "draft" ? null : now })

  test(
    "RevisionCampaignsQuery : les plus récentes d'abord ; sans notion, la ligne reste",
    inRollback(async () => {
      const course = await createCourse({ name: "Thalès", level: await createLevel("3ème") })
      const first = await campaign("r1", "active", (await createEssential(course, { name: "Réciproque" })).id)
      const second = await campaign("r2", "draft", null)
      expect(await new RevisionCampaignsQuery().call()).toEqual([
        { publicId: second.public_id, shortPath: "r2", status: "draft", notionName: null, courseName: null, levelName: null },
        { publicId: first.public_id, shortPath: "r1", status: "active", notionName: "Réciproque", courseName: "Thalès", levelName: "3ème" },
      ])
    }),
  )

  test(
    "notionOptions : notions publiées de leçons publiées, par niveau, leçon et position",
    inRollback(async () => {
      const [tle, third] = [await createLevel("Tle", 7), await createLevel("3ème", 4)]
      const suites = await createCourse({ name: "Suites", level: tle })
      const thales = await createCourse({ name: "Thalès", level: third })
      await createEssential(suites, { name: "Limite" })
      await createEssential(thales, { name: "Réciproque", position: 2 })
      await createEssential(thales, { name: "Théorème", position: 1 })
      await createEssential(thales, { status: "draft" })
      await createEssential(await createCourse({ status: "draft" }))
      expect(await new RevisionCampaignsQuery().notionOptions()).toEqual([
        {
          label: "3ème · Thalès",
          options: [
            ["Théorème", "theoreme"],
            ["Réciproque", "reciproque"],
          ],
        },
        { label: "Tle · Suites", options: [["Limite", "limite"]] },
      ])
    }),
  )

  test(
    "RevisionShortPathConstraint : une campagne publiée seulement, quelle que soit la casse",
    inRollback(async () => {
      const { id } = await createEssential(await createCourse())
      await campaign("revision-thales", "active", id)
      await campaign("en-preparation", "draft", id)
      const matches = (shortPath: string | null) => new RevisionShortPathConstraint().matches({ shortPath })
      expect(await matches("revision-thales")).toBe(true)
      expect(await matches("/Revision-Thales")).toBe(true)
      for (const path of ["en-preparation", "inconnu", "revision--thales", "", null]) expect(await matches(path)).toBe(false)
    }),
  )
})
