import { readFile } from "node:fs/promises"
import { basename, join } from "node:path"
import { type DB, db, sql } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { presence, squish, strip } from "@lnclass/domain/catalog/entities/ruby-text"
import { Slug } from "@lnclass/domain/catalog/entities/slug"
import type { TaxonomyLookup } from "@lnclass/domain/catalog/entities/taxonomy-lookup"
import { QuestionNode, type RawObject } from "@lnclass/domain/catalog/ports/content-tree-writer-port"
import { expect, test } from "vitest"
import { ContentTreeWriter } from "#server/infrastructure/catalog/repositories/content-tree-writer.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import {
  contentAuthor,
  courseNode,
  defined,
  essentialNode,
  exerciseNode,
  FIXTURES,
  rows,
  seedReferential,
  testDatabase,
} from "./support.ts"

/**
 * IM-13, ADR-0068 §4 : l'écriture en masse écrit exactement ce qu'écrivait l'écrivain d'avant. Les 4 leçons de Tle D (format 1, figées)
 * passent par write ; chaque ligne est comparée, champ par champ, à l'instantané pris AVANT l'optimisation. Il ne se régénère pas :
 * si ce test rougit, c'est l'implémentation qu'on corrige.
 */
const LESSONS = [
  "mathematiques/limites-et-continuite",
  "physique-chimie/cinematique-du-point",
  "physique-chimie/les-alcools",
  "svt/le-devenir-des-cellules-sexuelles-chez-les-mammiferes",
].toSorted((a, b) => (basename(a) < basename(b) ? -1 : 1))
const TABLES = ["courses", "essentials", "exercises", "questions", "answers", "action_text_rich_texts"] as const
type Line = Record<string, unknown>

// Identifiants, dates de création et auteur changent d'une base à l'autre ; les clés étrangères deviennent un chemin.
const IGNORED = "id public_id created_at updated_at author_id record_id course_id essential_id exercise_id question_id".split(" ")
// Colonnes venues après l'instantané (ADR-0091, 0115, 0116, 0121) : leurs valeurs par défaut sont vérifiées à part.
const ADDED_LATER =
  "numeric_tolerance match_content points unit starter criteria statement_blocks figures sheet_theme sheet figure_key hint subject_id blank"
const DROPPED = new Set([...IGNORED, ...ADDED_LATER.split(" ")])

type RawQuestion = RawObject
type RawExercise = { title?: string; name?: string; description?: string; exercise_type: string; questions: RawQuestion[] }
type RawEssential = { name: string; subtitle?: string; content: string; exercises?: RawExercise[] }
type RawCourse = {
  name: string
  subtitle?: string
  content?: string
  level_name: string
  series_name: string
  material_name: string
  essentials: RawEssential[]
}

/** Le format 1 n'est plus lu à l'import (ADR-0116) : ses nœuds sont bâtis ici, comme l'adaptateur d'alors les bâtissait. */
const legacyExercise = (exercise: RawExercise, index: number) =>
  exerciseNode(squish(exercise.title ?? exercise.name ?? ""), {
    // Un énoncé vide est NULL en base ; le type du port ne le dit pas.
    statement: presence(strip(exercise.description ?? "")) as string,
    exerciseType: exercise.exercise_type,
    position: index + 1,
    questions: exercise.questions.map((question, rank) => QuestionNode.fromImport(question, { position: rank + 1 })),
  })
const optional = (text: string | undefined) => presence(squish(text ?? ""))

function legacyCourse(root: RawCourse, lookup: TaxonomyLookup, courses: Set<string>, essentials: Set<string>) {
  const name = squish(root.name)
  const nodes = root.essentials.map((essential, index) =>
    essentialNode(Slug.unique(`${name} ${squish(essential.name)}`, { taken: essentials }), {
      name: squish(essential.name),
      subtitle: optional(essential.subtitle),
      content: essential.content,
      position: index + 1,
      exercises: (essential.exercises ?? []).map(legacyExercise),
    }),
  )
  const levelId = Number(defined(lookup.resolveLevel(root.level_name)).id)
  const materialId = Number(defined(lookup.resolveMaterial(root.material_name)).id)
  return courseNode(
    Slug.unique(name, { taken: courses }),
    { levelId, materialId },
    {
      name,
      subtitle: optional(root.subtitle),
      content: root.content ?? null,
      seriesId: Number(defined(lookup.resolveSeries(root.series_name)).id),
      essentials: nodes,
    },
  )
}

const json = async (path: string): Promise<unknown> => JSON.parse(await readFile(join(FIXTURES, path), "utf8"))
const names = async (table: "levels" | "series" | "materials") =>
  new Map((await rows(table)).map(({ id, name }): [unknown, string] => [id, name]))

/** Les lignes écrites, chacune sous un chemin stable : slug du cours ou de la fiche, puis positions. */
async function snapshot() {
  const taxonomy = { level_id: await names("levels"), series_id: await names("series"), material_id: await names("materials") }
  const paths = new Map<string, string>()
  const under = (table: keyof DB, id: unknown) => defined(paths.get(`${table} ${id}`))
  const pathOf: Record<(typeof TABLES)[number], (row: Line) => string> = {
    courses: (row) => String(row.slug),
    essentials: (row) => String(row.slug),
    exercises: (row) => `${under("essentials", row.essential_id)}/${row.position}`,
    questions: (row) => `${under("exercises", row.exercise_id)}/${row.position}`,
    answers: (row) => `${under("questions", row.question_id)}/${row.position}`,
    action_text_rich_texts: (row) =>
      `${row.record_type}:${under(row.record_type === "Orm::Course" ? "courses" : "essentials", row.record_id)}`,
  }
  const found = new Map<string, Line[]>()
  const snapshot: Record<string, Line[]> = {}
  for (const table of TABLES) {
    const { rows: written } = await sql<Line>`SELECT * FROM ${sql.table(table)} ORDER BY id`.execute(db())
    found.set(table, written)
    // L'instantané garde la position d'un exercice dans sa notion, et son sujet sous le nom « description ».
    const first = new Map<unknown, number>()
    if (table === "exercises")
      for (const { essential_id, position } of written)
        first.set(essential_id, Math.min(first.get(essential_id) ?? Number.POSITIVE_INFINITY, Number(position)))
    const lines = written.map((source) => {
      const { statement, ...rest } = source
      const row =
        table === "exercises"
          ? { ...rest, description: statement, position: Number(source.position) - defined(first.get(source.essential_id)) + 1 }
          : source
      const path = pathOf[table](row)
      paths.set(`${table} ${source.id}`, path)
      const line: Line = { path }
      for (const [column, value] of Object.entries(row)) {
        // ADR-0105 : née après l'instantané, vide pour une leçon sans image.
        if (DROPPED.has(column) || (column === "image_description" && value === null)) continue
        line[column] = column in taxonomy ? taxonomy[column as keyof typeof taxonomy].get(value) : value
      }
      return line
    })
    snapshot[table] = lines.toSorted((a, b) => (String(a.path) < String(b.path) ? -1 : 1))
  }
  const values = (table: (typeof TABLES)[number], column: string) => [
    ...new Set(defined(found.get(table)).map((row) => JSON.stringify(row[column]))),
  ]
  return { snapshot, values }
}

testDatabase()
test(
  "les 4 leçons de Tle D écrivent, ligne pour ligne, l'instantané pris avant l'optimisation",
  inRollback(async () => {
    await seedReferential()
    const author = await contentAuthor()
    const lookup = await new TaxonomyRepository().lookup()
    const taken = [new Set<string>(), new Set<string>()] as const
    const files = await Promise.all(LESSONS.map((lesson) => json(`lecons_v1/tle-d/${lesson}.json`) as Promise<{ courses: RawCourse[] }>))
    const courses = files.flatMap((file) => file.courses).map((root) => legacyCourse(root, lookup, ...taken))
    // Les 4 leçons sont écrites en un seul lot.
    const counts = await new ContentTreeWriter().write({ courses, authorId: author.id, at: new Date("2026-09-30T08:00:00Z") })

    const { snapshot: actual, values } = await snapshot()
    const expected = (await json("content_tree_snapshot.json")) as Record<string, Line[]>
    expect(counts.courses).toBe(4)
    expect(Object.keys(expected).toSorted()).toEqual([...TABLES].toSorted())
    for (const table of TABLES) expect(actual[table], table).toEqual(expected[table])
    const defaults: [(typeof TABLES)[number], string, unknown][] = [
      ["questions", "numeric_tolerance", null],
      ["answers", "match_content", null],
      ["questions", "points", 1],
      ["questions", "unit", null],
      ["questions", "starter", null],
      ["questions", "criteria", []],
      ["exercises", "statement_blocks", null],
      ["exercises", "figure_key", null],
      ["courses", "figures", []],
      ["courses", "sheet_theme", "blue"],
      ["essentials", "sheet", {}],
      ["courses", "author_id", author.id],
      ["essentials", "author_id", author.id],
      ["exercises", "author_id", author.id],
    ]
    for (const [table, column, value] of defaults) expect(values(table, column), `${table}.${column}`).toEqual([JSON.stringify(value)])
  }),
)
