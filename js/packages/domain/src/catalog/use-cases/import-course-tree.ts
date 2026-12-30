import { NaturalKey } from "../../shared/natural-key.ts"
import { newPublicId } from "../../shared/public-id.ts"
import { type Result, success } from "../../shared/result.ts"
import { ContentNode } from "../entities/content-node.ts"
import { Figure } from "../entities/figure.ts"
import { ImportContext } from "../entities/import-context.ts"
import { ImportError, type ImportErrorParams } from "../entities/import-error.ts"
import { ImportItem } from "../entities/import-item.ts"
import { NotionSheet } from "../entities/notion-sheet.ts"
import { charLength, type Hash, isBlank, isHash, parameterize, presence, squish, strip, toArray, toText } from "../entities/ruby-text.ts"
import { Slug } from "../entities/slug.ts"
import { Subject } from "../entities/subject.ts"
import type { TaxonomyLookup } from "../entities/taxonomy-lookup.ts"
import {
  type ContentTreeWriterPort,
  type CourseNode,
  type ExerciseNode,
  type NotionNode,
  QuestionNode,
  type RawObject,
  type ReplacedCounts,
  type SubjectNode,
} from "../ports/content-tree-writer-port.ts"
import { type CourseKey, type CourseRepositoryPort, type CourseStatuses, courseKey } from "../ports/course-repository-port.ts"
import type { EssentialRepositoryPort } from "../ports/essential-repository-port.ts"
import type { TaxonomyRepositoryPort } from "../ports/taxonomy-repository-port.ts"
import type { Importer, ImportWritten } from "./importer.ts"

/** ADR-0116 §4.1 : quatre problèmes pour toute la leçon, un ou deux exercices par notion. */
const LESSON_EXERCISES = 4
const ESSENTIAL_EXERCISES_MAX = 2
const DEFAULT_THEME = "blue"
/** ADR-0121 §4 : bornes de cet adaptateur seulement, la base ne les contraint pas. */
const HINT_MAX = 400
const SUBJECTS_MAX = 10
const SUBJECT_EXERCISES_MAX = 10
/** Lignes écrites → clé du détail du rapport (une notion est une ligne de la table des fiches). */
const DETAILS = [
  ["essentials", "essentials_created"],
  ["exercises", "exercises_created"],
  ["questions", "questions_created"],
  ["answers", "answers_created"],
] as const
/** Noté au rapport seulement quand la leçon porte des sujets. */
const SUBJECTS_DETAIL = "subjects_created"

/**
 * Ce que devient une leçon déjà présente (même titre, niveau, matière, série). draft (l'écran Imports, le seul mode qu'il passe) :
 * remplacée entière si elle et tout son contenu sont en brouillon, refusée sinon (ADR-0116 §4.4). Les autres sont réservés au chargement
 * automatique hors production : exercises (ADR-0122) remplace, publiée ou non, ses seuls exercices, problèmes et sujets ; lesson (ADR-0123,
 * Develop seul) la remplace entière, publiée ou non ; create_only (Staging) la laisse intacte, sans erreur.
 */
const REPLACE_MODES = ["draft", "exercises", "lesson", "create_only"] as const
export type ReplaceMode = (typeof REPLACE_MODES)[number]

/** Les slugs pris sont complétés au fil de la validation : deux leçons du fichier n'en partagent jamais un. */
type SlugSets = { readonly courseSlugs: Set<string>; readonly essentialSlugs: Set<string> }
export type CourseTreeData = SlugSets & { readonly lookup: TaxonomyLookup; readonly courseIds: ReadonlyMap<CourseKey, number> }

type Dependencies = {
  courses: CourseRepositoryPort
  essentials: EssentialRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  writer: ContentTreeWriterPort
  replace?: ReplaceMode
}

/** Adaptateur d'import des leçons v3 (figures, notions à fiche, exercices, sujets de devoir), tout en brouillon. */
export class ImportCourseTree implements Importer<CourseTreeData, CourseNode> {
  static readonly KIND = "course_tree"
  static readonly REPLACE_MODES = REPLACE_MODES
  readonly replaceMode: ReplaceMode
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    const mode = deps.replace ?? "draft"
    if (!REPLACE_MODES.includes(mode)) throw new RangeError(`mode de remplacement inconnu : ${mode}`)
    this.replaceMode = mode
    this.#deps = deps
  }

  /** Une leçon n'a pas de parent : l'enveloppe ne cite aucune cible. */
  async resolveTarget(): Promise<Result<unknown>> {
    return success()
  }

  async prepare({ target }: { target: unknown }): Promise<ImportContext<CourseTreeData>> {
    const { courses, essentials, taxonomy } = this.#deps
    return new ImportContext({
      target,
      existingKeys: await courses.existingKeys(),
      data: {
        lookup: await taxonomy.lookup(),
        courseIds: await courses.idsByKey(),
        courseSlugs: await courses.takenSlugs(),
        essentialSlugs: await essentials.takenSlugs(),
      },
    })
  }

  async validateRoot(input: { root: unknown; path: string; context: ImportContext<CourseTreeData> }): Promise<ImportItem<CourseNode>> {
    const { root, path } = input
    const { data } = input.context
    if (!isHash(root)) return new ImportItem({ path, errors: [ruleError(path, "schema")] })

    const errors = lessonErrors(root, path, data.lookup)
    if (errors.length > 0) return new ImportItem({ path, errors })

    const taxonomy = taxonomyOf(root, data.lookup)
    const key = courseKey(nameOf(root), taxonomy)
    const existingId = data.courseIds.get(key)
    if (existingId === undefined) return new ImportItem({ path, key, plan: courseNode(root, taxonomy, data, null) })
    // Même clé que la base : le moteur compte la leçon parmi les ignorées (doublon) et n'écrit rien.
    if (this.replaceMode === "create_only") return new ImportItem({ path, key })

    const refusals = await this.#replacementErrors(root, path, existingId)
    if (refusals.length > 0) return new ImportItem({ path, errors: refusals })

    // Ni le slug de la leçon ni ceux des notions ne sont tirés ici : l'écrivain garde le premier et choisit les seconds.
    const plan = courseNode(root, taxonomy, { courseSlugs: new Set(), essentialSlugs: new Set() }, existingId)
    // La clé n'est pas celle d'existingKeys : le moteur ne l'ignore pas comme un doublon.
    return new ImportItem({ path, key: `replace:${key}`, plan })
  }

  /**
   * Tout le lot dans la transaction du moteur. Les leçons neuves s'écrivent en masse ; chaque leçon réimportée est remplacée, verrouillée et
   * ses contenus relus sous verrou (ADR-0116 §4.4).
   */
  async write(input: { items: readonly ImportItem<CourseNode>[]; authorId: number; at: Date }): Promise<ImportWritten> {
    const { items, authorId, at } = input
    const plans = items.flatMap(({ plan }) => plan ?? [])
    const fresh = plans.filter(({ existingId }) => existingId === null)
    const created = await this.#deps.writer.write({ courses: fresh, authorId, at })
    const details = Object.fromEntries(DETAILS.map(([rows, detail]) => [detail, created[rows]]))
    let subjects = fresh.reduce((sum, node) => sum + node.subjects.length, 0)
    for (const tree of plans) {
      if (tree.existingId === null) continue
      const counts = await this.#replace({ courseId: tree.existingId, tree })
      for (const [rows, detail] of DETAILS) details[detail] = (details[detail] ?? 0) + counts[rows]
      subjects += counts.subjects
    }
    if (subjects > 0) details[SUBJECTS_DETAIL] = subjects
    return { imported: items.length, details }
  }

  #replace(input: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts> {
    const { writer } = this.#deps
    if (this.replaceMode === "exercises") return writer.replaceExercises(input)
    return this.replaceMode === "lesson" ? writer.replaceLesson(input) : writer.replaceDraft(input)
  }

  /**
   * draft : la leçon et tout son contenu doivent être en brouillon. exercises : les exercices du fichier se rattachent aux notions en place
   * par leur nom (squish) ; une notion introuvable refuse la leçon.
   */
  async #replacementErrors(course: Hash, path: string, id: number): Promise<ImportError[]> {
    if (this.replaceMode === "draft") {
      const statuses = await this.#deps.courses.statusForUpdate({ id })
      return isDraft(statuses) ? [] : [ruleError(path, "lesson_already_published", { course: nameOf(course) })]
    }
    if (this.replaceMode !== "exercises") return []

    const present = new Set((await this.#deps.essentials.names({ courseId: id })).map(squish))
    return listOf(course.notions).flatMap((notion, index) => {
      const name = nameOf(notion)
      return present.has(name) ? [] : [ruleError(`${path}.notions[${index}].name`, "notion_not_found", { name })]
    })
  }
}

const isDraft = (statuses: CourseStatuses | null): boolean =>
  statuses !== null && statuses.course === "draft" && statuses.contents.every((status) => status === "draft")

const ruleError = (path: string, code: string, params: ImportErrorParams = {}) => new ImportError({ path, code, params })
/** Une valeur d'un type que la clé n'admet pas : la raison « schema », avec le type attendu. */
const typeError = (path: string, keyword: "string" | "array" | "object") => ruleError(path, "schema", { keyword })
const cleaned = (value: unknown): string => squish(toText(value))
const nameOf = (node: Hash): string => cleaned(node.name)
/** Les objets d'une liste déjà validée. */
const listOf = (value: unknown): Hash[] => toArray(value).filter(isHash)

function lessonErrors(course: Hash, path: string, lookup: TaxonomyLookup): ImportError[] {
  const figureKeys = new Set(listOf(course.figures).flatMap(({ key }) => key ?? []))
  const notions = toArray(course.notions)
  return [
    ...ContentNode.validateLesson(course, { path, lookup }),
    ...ContentNode.validateFigures(course.figures, path),
    ...notions.flatMap((notion, index) => notionErrors(notion, `${path}.notions[${index}]`, figureKeys, nameOf(course))),
    ...repeatedNotions(notions, path),
    ...problemErrors(course, path, figureKeys),
    ...subjectErrors(course.subjects, `${path}.subjects`, figureKeys, nameOf(course)),
  ]
}

/** Les sujets de devoir de la leçon (absents ou null : aucun). Un type inattendu est refusé au chemin de la clé, jamais converti. */
function subjectErrors(subjects: unknown, path: string, figureKeys: ReadonlySet<unknown>, course: string): ImportError[] {
  if (subjects == null) return []
  if (!Array.isArray(subjects)) return [typeError(path, "array")]

  const counted = subjects.length > SUBJECTS_MAX ? [ruleError(path, "too_many_subjects", { course, max: SUBJECTS_MAX })] : []
  return [...counted, ...subjects.flatMap((subject, index) => subjectItemErrors(subject, `${path}[${index}]`, figureKeys))]
}

function subjectItemErrors(subject: unknown, path: string, figureKeys: ReadonlySet<unknown>): ImportError[] {
  if (!isHash(subject)) return [typeError(path, "object")]

  const title = typeof subject.title === "string" ? squish(subject.title) : ""
  return [
    ...boundedText(subject.title, `${path}.title`, Subject.TITLE_MAX, squish),
    ...boundedText(subject.notions, `${path}.notions`, Subject.NOTIONS_MAX, strip),
    ...subjectExerciseErrors(subject.exercises, `${path}.exercises`, title, figureKeys),
  ]
}

/** Les règles de tout exercice v3, sans notion (la base le garantit aussi). */
function subjectExerciseErrors(exercises: unknown, path: string, subject: string, figureKeys: ReadonlySet<unknown>): ImportError[] {
  if (exercises != null && !Array.isArray(exercises)) return [typeError(path, "array")]
  if (exercises == null || exercises.length === 0) return [ruleError(path, "blank")]

  const max = SUBJECT_EXERCISES_MAX
  const counted = exercises.length > max ? [ruleError(path, "too_many_subject_exercises", { subject, max })] : []
  return [
    ...counted,
    ...exercises.flatMap((exercise, index) => {
      const errors = exerciseErrors(exercise, `${path}[${index}]`, figureKeys)
      return isHash(exercise) && isPresent(exercise.notion)
        ? [...errors, ruleError(`${path}[${index}].notion`, "subject_exercise_with_notion", { subject })]
        : errors
    }),
  ]
}

/** Object#present? d'une valeur de JSON. */
const isPresent = (value: unknown): boolean => {
  if (typeof value === "string") return !isBlank(value)
  if (Array.isArray(value)) return value.length > 0
  return isHash(value) ? Object.keys(value).length > 0 : value != null && value !== false
}

/** Un texte : de 1 caractère jusqu'à max, une fois nettoyé ; un autre type est refusé, jamais converti. */
function boundedText(value: unknown, path: string, max: number, clean: (text: string) => string): ImportError[] {
  if (typeof value !== "string") return [typeError(path, "string")]

  const size = charLength(clean(value))
  if (size === 0) return [ruleError(path, "blank")]
  return size > max ? [ruleError(path, "too_long", { max })] : []
}

function notionErrors(notion: unknown, path: string, figureKeys: ReadonlySet<unknown>, course: string): ImportError[] {
  const errors = ContentNode.validateNotion(notion, { path })
  if (!isHash(notion)) return errors

  const exercises = notionExercises(notion)
  const cited = [...errors, ...ContentNode.validateFigureCitation(notion.figure, figureKeys, `${path}.figure`)]
  const count = exercises.length
  if (count < 1 || count > ESSENTIAL_EXERCISES_MAX) {
    return [...cited, ruleError(`${path}.exercise`, "essential_exercise_count", { course, name: nameOf(notion), count })]
  }
  // Un objet garde son chemin « .exercise » ; une liste donne « .exercise[0] », « .exercise[1] ».
  const pathOf = (index: number) => (Array.isArray(notion.exercise) ? `${path}.exercise[${index}]` : `${path}.exercise`)
  return [...cited, ...exercises.flatMap((exercise, index) => exerciseErrors(exercise, pathOf(index), figureKeys))]
}

/** `exercise` est un objet (un exercice) ou une liste (de un à deux, ADR-0116 amendé le 2026-10-31). */
function notionExercises({ exercise }: Hash): readonly unknown[] {
  if (isHash(exercise)) return [exercise]
  return Array.isArray(exercise) ? exercise : []
}

function problemErrors(course: Hash, path: string, figureKeys: ReadonlySet<unknown>): ImportError[] {
  const problems = toArray(course.exercises)
  const params = { course: nameOf(course), count: problems.length, expected: LESSON_EXERCISES }
  return [
    ...(problems.length === LESSON_EXERCISES ? [] : [ruleError(`${path}.exercises`, "lesson_exercise_count", params)]),
    ...problems.flatMap((exercise, rank) => exerciseErrors(exercise, `${path}.exercises[${rank}]`, figureKeys)),
  ]
}

function exerciseErrors(exercise: unknown, path: string, figureKeys: ReadonlySet<unknown>): ImportError[] {
  if (!isHash(exercise)) return [ruleError(path, "schema")]

  return [
    ...ContentNode.validateExerciseV3(exercise, { path }),
    ...(cleaned(exercise.statement) === "" ? [ruleError(`${path}.statement`, "blank")] : []),
    ...(exercise.hint == null ? [] : boundedText(exercise.hint, `${path}.hint`, HINT_MAX, strip)),
    ...ContentNode.validateFigureCitation(exercise.figure, figureKeys, `${path}.figure`),
  ]
}

/** L'index unique (leçon, nom) refuserait la seconde notion : l'erreur est notée à son chemin, pas à l'écriture. */
function repeatedNotions(notions: readonly unknown[], path: string): ImportError[] {
  const seen = new Set<string>()
  return notions.flatMap((notion, index) => {
    if (!isHash(notion)) return []

    const name = NaturalKey.normalize(toText(notion.name))
    const repeated = seen.has(name)
    if (name !== "") seen.add(name)
    return repeated ? [ruleError(`${path}.notions[${index}].name`, "invalid_value", { value: notion.name })] : []
  })
}

type CourseTaxonomyIds = { levelId: number; materialId: number; seriesId: number | null }
/** Une série est facultative : ContentNode a déjà refusé un niveau, une matière ou une série donnée mais inconnus. */
function taxonomyOf(course: Hash, lookup: TaxonomyLookup): CourseTaxonomyIds {
  const level = lookup.resolveLevel(toText(course.level_name))
  const material = lookup.resolveMaterial(toText(course.material_name))
  if (level === null || material === null) throw new Error("niveau ou matière inconnus après validation")
  return { levelId: level.id, materialId: material.id, seriesId: lookup.resolveSeries(toText(course.series_name))?.id ?? null }
}

function courseNode(course: Hash, taxonomy: CourseTaxonomyIds, slugs: SlugSets, existingId: number | null): CourseNode {
  const name = nameOf(course)
  return {
    slug: existingId === null ? slugFor(name, "course", slugs.courseSlugs) : null,
    name,
    subtitle: presence(cleaned(course.subtitle)),
    content: null,
    ...taxonomy,
    essentials: [],
    exercises: listOf(course.exercises).map(exerciseNode),
    existingId,
    figures: listOf(course.figures).map(figureHash),
    sheetTheme: presence(toText(course.theme)) ?? DEFAULT_THEME,
    notions: listOf(course.notions).map((notion, index) => notionNode(notion, name, index, slugs)),
    subjects: listOf(course.subjects).map((subject, index) => subjectNode(subject, index, existingId)),
  }
}

function figureHash(raw: Hash): RawObject {
  const { key, kind, description, params, controls } = Figure.fromRaw(raw)
  return { key, kind, description: squish(description), params, controls }
}

/** Même slug que l'ORM : tiré du nom de la leçon puis de celui de la notion. */
function notionNode(notion: Hash, courseName: string, index: number, { essentialSlugs }: SlugSets): NotionNode {
  const name = nameOf(notion)
  return {
    slug: slugFor(`${courseName} ${name}`, "essential", essentialSlugs),
    courseId: null,
    name,
    position: index + 1,
    sheet: sheetHash(notion),
    exercises: listOf(notionExercises(notion)).map(exerciseNode),
  }
}

/** Le texte reste brut : jamais assaini, jamais rendu comme du HTML. */
const subjectNode = (subject: Hash, index: number, courseId: number | null): SubjectNode => ({
  courseId,
  position: index + 1,
  title: cleaned(subject.title),
  notions: strip(toText(subject.notions)),
  exercises: listOf(subject.exercises).map(exerciseNode),
})

/** La fiche en jsonb ; la clé practice n'existe que si la notion a un entraînement (déjà validé), écrit tel que reçu. */
function sheetHash(notion: Hash): RawObject {
  const sheet = NotionSheet.fromRaw(notion)
  return {
    remember: sheet.remember,
    method: sheet.methodSteps,
    example: { statement: sheet.exampleStatement, steps: sheet.exampleSteps },
    pitfall: sheet.pitfall,
    figure_key: sheet.figureKey,
    ...(sheet.practice && { practice: notion.practice }),
  }
}

const exerciseNode = (exercise: Hash): ExerciseNode => {
  const blocks = listOf(exercise.statement_blocks)
  return {
    publicId: newPublicId(),
    essentialId: null,
    title: cleaned(exercise.title),
    statement: strip(toText(exercise.statement)),
    exerciseType: toText(exercise.exercise_type),
    position: null,
    statementBlocks: blocks.length > 0 ? blocks : null,
    figureKey: presence(toText(exercise.figure)),
    hint: presence(strip(toText(exercise.hint))),
    questions: listOf(exercise.questions).map((question, rank) => QuestionNode.fromImport(question, { position: rank + 1 })),
  }
}

/** Un nom sans lettre latine (« π ») donne un slug vide : le nom du modèle le remplace, comme dans l'ORM. */
const slugFor = (source: string, fallback: string, taken: Set<string>): string =>
  Slug.unique(presence(parameterize(source)) ?? fallback, { taken })
