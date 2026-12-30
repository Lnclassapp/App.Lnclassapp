import { db, jsonb, sql } from "@lnclass/db"
import { isBlank, presence, squish, strip } from "@lnclass/domain/catalog/entities/ruby-text"
import { Slug } from "@lnclass/domain/catalog/entities/slug"
import {
  type AnswerNode,
  type ContentTreeWriterPort,
  type CourseNode,
  type EssentialNode,
  type ExerciseNode,
  NOT_DRAFT,
  type NotionNode,
  type QuestionNode,
  type RawObject,
  type ReplacedCounts,
  type SubjectNode,
  type WrittenCounts,
} from "@lnclass/domain/catalog/ports/content-tree-writer-port"
import pg from "pg"
import { log } from "#server/http/log.ts"
import { RichTextSanitizer } from "#server/infrastructure/shared/rich-text-sanitizer.ts"
import { destroyImagesOf } from "./course-repository.ts"
import { affected, anyOf } from "./rows.ts"

/** Un contenu de la leçon n'est plus en brouillon : traité comme un refus de la base (CHECK), que le moteur d'import note. */
export class NotDraft extends pg.DatabaseError {
  constructor(message: string) {
    super(message, message.length, "error")
    Object.assign(this, { name: NOT_DRAFT, code: "23514" })
  }
}

/** L'auteur et l'heure de toutes les lignes d'une écriture. */
type Stamp = { readonly authorId: number; readonly at: Date }
type Placed<Node> = Node & { readonly courseId: number }
/** Un exercice de toute la leçon ou d'un sujet : sans notion, il prend la leçon donnée. */
type LessonWide = { readonly node: ExerciseNode; readonly courseId: number; readonly subjectId: number | null }
type LockedCourse = {
  readonly id: number
  readonly slug: string
  readonly status: string
  readonly author_id: number
  readonly figures: unknown
}
type Deleted = Record<string, number>

export class ContentTreeWriter implements ContentTreeWriterPort {
  /**
   * Une table après l'autre, parents d'abord : les ids des cours et des fiches sont relus par slug, ceux des exercices et des questions
   * réservés d'avance (ADR-0068 §4). Une leçon déjà en base (existingId) n'est pas réécrite, ni ses notions : ses exercices sont archivés,
   * puis remplacés.
   */
  async write(input: {
    authorId: number
    at: Date
    courses?: readonly CourseNode[]
    essentials?: readonly EssentialNode[]
    exercises?: readonly ExerciseNode[]
  }): Promise<WrittenCounts> {
    await forbidSequentialScans()
    const stamp = { authorId: input.authorId, at: input.at }
    const all = input.courses ?? []
    const kept = all.flatMap((course) => (course.existingId === null ? [] : [{ ...course, id: course.existingId }]))
    const archived = await archiveExercises(
      kept.map((course) => course.id),
      input.at,
    )
    const fresh = all.filter((course) => course.existingId === null)
    const courseIds = await insertBySlug("courses", fresh.map(courseRow), stamp)
    const courses = fresh.map((course) => ({ ...course, id: fetch(courseIds, course.slug) }))
    await writeRichTexts(courses, stamp)

    const essentials = [
      ...(input.essentials ?? []),
      ...courses.flatMap((course) => course.essentials.map((node) => ({ ...node, courseId: course.id }))),
    ]
    const essentialIds = await insertBySlug("essentials", essentials.map(essentialRow), stamp)
    // Les notions v3 (fiche en jsonb) sont des lignes de la même table ; leurs exercices suivent ceux des fiches.
    const notions = courses.flatMap((course) => course.notions.map((node) => ({ ...node, courseId: course.id })))
    const notionIds = await insertBySlug("essentials", notions.map(notionRow), stamp)

    const exercises = [
      ...(input.exercises ?? []),
      ...exercisesOf(essentials, (essential) => fetch(essentialIds, essential.slug)),
      ...exercisesOf(notions, (notion) => fetch(notionIds, notion.slug)),
      ...kept.flatMap((course) => exercisesOf(course.essentials, (essential) => essential.existingId)),
    ]
    // Les exercices de toute la leçon viennent après ceux des notions (ADR-0113 §4.1), ceux des sujets en dernier (ADR-0121 §4).
    const lessonWide = [...courses, ...kept].flatMap((course) => lessonWideOf(course, course.id))
    const subjects = courses.flatMap((course) => course.subjects.map((node) => ({ ...node, courseId: course.id })))
    const counts = await writeExercises(exercises, [...lessonWide, ...(await insertSubjects(subjects, stamp))], stamp)

    return { courses: courses.length, essentials: essentials.length + notions.length, ...counts, archived }
  }

  /** ADR-0116 §4.4 : une leçon encore en brouillon, dans la transaction de l'appelant. Elle garde son id, son slug et son auteur. */
  async replaceDraft({ courseId, tree }: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts> {
    await forbidSequentialScans()
    const course = await lockCourse(courseId)
    if (!(await isDraft(course))) throw new NotDraft(`la leçon ${course.slug} ou l'un de ses contenus n'est plus en brouillon`)
    return rewrite(course, tree)
  }

  /**
   * ADR-0123 (chargement automatique, Develop seul) : comme replaceDraft mais sans sa garde, avec ce qui se rattache à la leçon. Son statut
   * ne change pas ; tout ce qui est réécrit est en brouillon.
   */
  async replaceLesson({ courseId, tree }: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts> {
    await forbidSequentialScans()
    return rewrite(await lockCourse(courseId), tree)
  }

  /**
   * Chargement automatique hors production : seuls les exercices des notions, les problèmes et les sujets, publiés ou non, sont remplacés,
   * avec ce qui s'y rattache. Les exercices du nœud se rattachent aux notions en place par leur nom ; une notion introuvable lève avant
   * toute suppression. Les figures citées sont ajoutées à celles de la leçon, ou les remplacent par leur clé. essentials vaut 0.
   */
  async replaceExercises({ courseId, tree }: { courseId: number; tree: CourseNode }): Promise<ReplacedCounts> {
    await forbidSequentialScans()
    const course = await lockCourse(courseId)
    const known = await db().selectFrom("essentials").select(["name", "id"]).where("course_id", "=", courseId).forUpdate().execute()
    const notionIds = new Map(known.map((notion) => [squish(notion.name), notion.id]))
    const exercises = exercisesOf(tree.notions, (notion) => fetch(notionIds, squish(notion.name)))

    const stamp = { authorId: course.author_id, at: new Date() }
    const deleted = await deleteContent(courseId, { keepNotions: true })
    log.info("import_exercises_replaced", { course_id: courseId, slug: course.slug, deleted })
    const nodes = [...exercises, ...tree.exercises, ...tree.subjects.flatMap((subject) => subject.exercises)]
    const cited = new Set(nodes.map((node) => node.figureKey).filter((key) => key !== null))
    const figures = jsonb(mergedFigures(course.figures as RawObject[], tree.figures, cited))
    await db().updateTable("courses").set({ figures, updated_at: stamp.at }).where("id", "=", courseId).execute()

    const subjects = tree.subjects.map((node) => ({ ...node, courseId }))
    const tail = [...lessonWideOf(tree, courseId), ...(await insertSubjects(subjects, stamp))]
    return { courses: 1, essentials: 0, ...(await writeExercises(exercises, tail, stamp)), subjects: subjects.length }
  }
}

/** La leçon verrouillée réécrite entière : id, slug, auteur et statut restent ; son texte de cours (format 1) part, le format 3 n'en a pas. */
async function rewrite(course: LockedCourse, tree: CourseNode): Promise<ReplacedCounts> {
  const courseId = course.id
  const stamp = { authorId: course.author_id, at: new Date() }
  const deleted = await deleteContent(courseId, { keepNotions: false })
  deleted.course_text = await affected(
    sql`DELETE FROM action_text_rich_texts WHERE record_type = 'Orm::Course' AND record_id = ${courseId} AND name = 'content'`,
  )
  log.info("import_lesson_replaced", { course_id: courseId, slug: course.slug, deleted })
  await db()
    .updateTable("courses")
    .set({
      name: tree.name,
      subtitle: tree.subtitle,
      figures: jsonb(tree.figures),
      sheet_theme: tree.sheetTheme,
      updated_at: stamp.at,
    })
    .where("id", "=", courseId)
    .execute()

  const taken = new Set((await db().selectFrom("essentials").select("slug").execute()).map((row) => row.slug))
  const notions = tree.notions.map((node) => ({ ...node, courseId, slug: Slug.unique(node.slug, { taken }) }))
  const notionIds = await insertBySlug("essentials", notions.map(notionRow), stamp)
  const exercises = exercisesOf(notions, (notion) => fetch(notionIds, notion.slug))
  const subjects = tree.subjects.map((node) => ({ ...node, courseId }))
  const tail = [...lessonWideOf(tree, courseId), ...(await insertSubjects(subjects, stamp))]
  return { courses: 1, essentials: notions.length, ...(await writeExercises(exercises, tail, stamp)), subjects: subjects.length }
}

/**
 * Les contrôles de clé étrangère gardent le plan choisi quand la table parente était presque vide : un parcours complet par ligne, coût
 * quadratique. Sans parcours séquentiel, jusqu'à la fin de la transaction du lot, ils passent par la clé primaire.
 */
const forbidSequentialScans = () => sql`SET LOCAL enable_seqscan = off`.execute(db())

const lockCourse = (id: number): Promise<LockedCourse> =>
  db()
    .selectFrom("courses")
    .select(["id", "slug", "status", "author_id", "figures"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirstOrThrow()

/** La leçon et tout son contenu n'ont jamais été publiés ni archivés. Les lignes sont verrouillées en même temps que lues. */
async function isDraft(course: LockedCourse): Promise<boolean> {
  if (course.status !== "draft") return false
  const essentials = await db().selectFrom("essentials").select("status").where("course_id", "=", course.id).forUpdate().execute()
  const exercises = await db().selectFrom("exercises").select("status").where("course_id", "=", course.id).forUpdate().execute()
  return [...essentials, ...exercises].every((row) => row.status === "draft")
}

/** Les figures de la leçon, celles du fichier citées y remplaçant leur homonyme ou s'y ajoutant ; les autres restent. */
function mergedFigures(current: readonly RawObject[], incoming: readonly RawObject[], cited: ReadonlySet<unknown>): RawObject[] {
  const fresh = new Map(incoming.filter((figure) => cited.has(figure.key)).map((figure) => [figure.key, figure]))
  const kept = current.map((figure) => {
    const replacement = fresh.get(figure.key)
    fresh.delete(figure.key)
    return replacement ?? figure
  })
  return [...kept, ...fresh.values()]
}

/** Les exercices de ces notions ou de ces fiches, avec l'id de la leur. */
const exercisesOf = <Parent extends { readonly exercises: readonly ExerciseNode[] }>(
  parents: readonly Parent[],
  idOf: (parent: Parent) => number | null,
): ExerciseNode[] => parents.flatMap((parent) => parent.exercises.map((node) => ({ ...node, essentialId: idOf(parent) })))

const lessonWideOf = (course: CourseNode, courseId: number): LessonWide[] =>
  course.exercises.map((node) => ({ node, courseId, subjectId: null }))

/** Les sujets de devoir, numérotés de 1 dans chaque leçon, dans l'ordre reçu. → leurs exercices, avec leur leçon et leur sujet */
async function insertSubjects(subjects: readonly Placed<SubjectNode>[], stamp: Stamp): Promise<LessonWide[]> {
  const numbered = [...Map.groupBy(subjects, (subject) => subject.courseId).values()].flatMap((nodes) =>
    nodes.map((node, index) => ({ node, position: index + 1 })),
  )
  const rows = numbered.map(({ node, position }) => ({ course_id: node.courseId, position, title: node.title, notions: node.notions }))
  const inserted = await insert("subjects", rows, stamp, ["id", "course_id", "position"])
  const ids = new Map(inserted.map((row) => [`${row.course_id}:${row.position}`, Number(row.id)]))
  return numbered.flatMap(({ node, position }) => {
    const subjectId = fetch(ids, `${node.courseId}:${position}`)
    return node.exercises.map((exercise) => ({ node: exercise, courseId: node.courseId, subjectId }))
  })
}

/** Les exercices des notions (head) d'abord, puis ceux de toute la leçon et des sujets (tail), leurs questions et leurs propositions. */
async function writeExercises(head: readonly ExerciseNode[], tail: readonly LessonWide[], stamp: Stamp) {
  const courseOf = await courseIdsOf(head)
  const placed: LessonWide[] = [...head.map((node) => ({ node, courseId: fetch(courseOf, node.essentialId), subjectId: null })), ...tail]
  const exerciseIds = await reserveIds("exercises", placed.length)
  const positions = await coursePositions(placed.map(({ courseId }) => courseId))
  const exercises = placed.map((exercise, index) => ({ ...exercise, id: at(exerciseIds, index), position: at(positions, index) }))
  await insert("exercises", exercises.map(exerciseRow), stamp)

  const nodes = exercises.flatMap(({ id, node }) => node.questions.map((question) => ({ exerciseId: id, node: question })))
  const questionIds = await reserveIds("questions", nodes.length)
  const questions = nodes.map((question, index) => ({ ...question, id: at(questionIds, index) }))
  await insert("questions", questions.map(questionRow), stamp)
  const answers = questions.flatMap(({ id, node }) => node.answers.map((answer) => answerRow(id, answer)))
  await insert("answers", answers, stamp)

  return { exercises: exercises.length, questions: questions.length, answers: answers.length }
}

/** La leçon de chaque notion qui porte un exercice (les fiches viennent d'être écrites, dans la même transaction). */
async function courseIdsOf(exercises: readonly ExerciseNode[]): Promise<Map<number | null, number>> {
  const ids = [...new Set(exercises.map((node) => node.essentialId).filter((id) => id !== null))]
  const query = sql<{ id: number; course_id: number }>`SELECT id, course_id FROM essentials WHERE id = ${anyOf(ids)}`
  return new Map((await query.execute(db())).rows.map((row) => [row.id, row.course_id]))
}

/**
 * La position est unique par leçon : elle suit la dernière de la leçon (archivés compris), dans l'ordre d'arrivée. node.position n'est pas
 * lue : de 1 à n sans trou ni doublon, quelle que soit la façon dont l'appelant numérote ses nœuds.
 */
async function coursePositions(owners: readonly number[]): Promise<number[]> {
  const query = sql<{ course_id: number; last: number }>`
    SELECT course_id, MAX(position) AS last FROM exercises WHERE course_id = ${anyOf([...new Set(owners)])} GROUP BY course_id`
  const last = new Map((await query.execute(db())).rows.map((row) => [row.course_id, row.last]))
  return owners.map((courseId) => {
    const position = (last.get(courseId) ?? 0) + 1
    last.set(courseId, position)
    return position
  })
}

/** Réimport (ADR-0113 §4.5) : les exercices restent lisibles, jamais modifiés ; leurs assignations actives sont archivées avec eux. */
async function archiveExercises(courseIds: readonly number[], at: Date): Promise<number> {
  if (courseIds.length === 0) return 0
  const query = sql<{ id: number }>`SELECT id FROM exercises WHERE course_id = ${anyOf(courseIds)} AND status <> 'archived'`
  const ids = anyOf((await query.execute(db())).rows.map((row) => row.id))
  await sql`UPDATE classroom_assignments SET status = 'archived', archived_at = ${at}, updated_at = ${at}
            WHERE assignable_type = 'Exercise' AND assignable_id = ${ids} AND status <> 'archived'`.execute(db())
  return affected(sql`UPDATE exercises SET status = 'archived', archived_at = ${at}, updated_at = ${at} WHERE id = ${ids}`)
}

/**
 * Du plus dépendant au moins dépendant (toutes les clés étrangères sont RESTRICT). keepNotions : les notions, leurs lectures et les lacunes
 * qui ne naissent pas des séances supprimées restent. → nombre de lignes supprimées par table
 */
async function deleteContent(courseId: number, { keepNotions }: { keepNotions: boolean }): Promise<Deleted> {
  const idsOf = async (query: ReturnType<typeof sql<{ id: number }>>): Promise<number[]> =>
    (await query.execute(db())).rows.map((row) => row.id)
  const exercises = anyOf(await idsOf(sql`SELECT id FROM exercises WHERE course_id = ${courseId}`))
  const essentials = anyOf(await idsOf(sql`SELECT id FROM essentials WHERE course_id = ${courseId}`))
  const questionIds = await idsOf(sql`SELECT id FROM questions WHERE exercise_id = ${exercises}`)
  const questions = anyOf(questionIds)
  const sessions = anyOf(await idsOf(sql`SELECT id FROM exercise_sessions WHERE exercise_id = ${exercises}`))
  const ofNotions = keepNotions ? sql`` : sql`OR essential_id = ${essentials}`
  const gaps = anyOf(
    await idsOf(
      sql`SELECT id FROM knowledge_gaps WHERE source_session_id = ${sessions} OR resolved_by_session_id = ${sessions} ${ofNotions}`,
    ),
  )
  // Une séance de remédiation (la base veut une lacune avec elle) devient ordinaire quand sa lacune disparaît.
  await sql`UPDATE exercise_sessions SET kind = 'standard', knowledge_gap_id = NULL WHERE knowledge_gap_id = ${gaps}`.execute(db())
  const deleted: Deleted = {
    knowledge_gaps: await affected(sql`DELETE FROM knowledge_gaps WHERE id = ${gaps}`),
    exercise_badges: await affected(sql`DELETE FROM exercise_badges WHERE exercise_id = ${exercises}`),
    question_attempts: await affected(
      sql`DELETE FROM question_attempts WHERE exercise_session_id = ${sessions} OR question_id = ${questions}`,
    ),
    exercise_sessions: await affected(sql`DELETE FROM exercise_sessions WHERE id = ${sessions}`),
    offline_pack_deliveries: await affected(sql`DELETE FROM offline_pack_deliveries WHERE exercise_id = ${exercises}`),
    classroom_assignments: await affected(
      sql`DELETE FROM classroom_assignments WHERE assignable_type = 'Exercise' AND assignable_id = ${exercises}`,
    ),
    question_images: await destroyImagesOf(questionIds),
    answers: await affected(sql`DELETE FROM answers WHERE question_id = ${questions}`),
    questions: await affected(sql`DELETE FROM questions WHERE id = ${questions}`),
    exercises: await affected(sql`DELETE FROM exercises WHERE id = ${exercises}`),
    subjects: await affected(sql`DELETE FROM subjects WHERE course_id = ${courseId}`),
  }
  if (keepNotions) return deleted

  deleted.essential_reads = await affected(sql`DELETE FROM essential_reads WHERE essential_id = ${essentials}`)
  deleted.essentials = await affected(sql`DELETE FROM essentials WHERE id = ${essentials}`)
  return deleted
}

type Table = "courses" | "essentials" | "subjects" | "exercises" | "questions" | "answers" | "action_text_rich_texts"
type Row = Readonly<Record<string, unknown>>
const AUTHORED: ReadonlySet<Table> = new Set(["courses", "essentials", "exercises"])

/**
 * Une requête par table, quel que soit le nombre de lignes : elles passent en un seul paramètre JSON, là où Rails utilise COPY. Contraintes
 * et index s'appliquent, un refus de la base lève, et le moteur rejoue le lot élément par élément.
 */
async function insert(table: Table, rows: readonly Row[], { authorId, at }: Stamp, returning: readonly string[] = ["id"]): Promise<Row[]> {
  const [first] = rows
  if (!first) return []
  const added = { ...(AUTHORED.has(table) && { author_id: authorId }), created_at: at, updated_at: at }
  const columns = sql.join([...Object.keys(first), ...Object.keys(added)].map((column) => sql.ref(column)))
  const { rows: inserted } = await sql<Row>`
    INSERT INTO ${sql.table(table)} (${columns})
    SELECT ${columns} FROM json_populate_recordset(NULL::${sql.table(table)}, ${JSON.stringify(rows.map((row) => ({ ...row, ...added })))}::json)
    RETURNING ${sql.join(returning.map((column) => sql.ref(column)))}`.execute(db())
  return inserted
}

const insertBySlug = async (table: "courses" | "essentials", rows: readonly Row[], stamp: Stamp): Promise<Map<string, number>> =>
  new Map((await insert(table, rows, stamp, ["id", "slug"])).map((row) => [String(row.slug), Number(row.id)]))

/** Une requête pour tous les ids d'une table ; croissants, dans l'ordre des lignes, comme l'aurait donné un INSERT. */
async function reserveIds(table: "exercises" | "questions", count: number): Promise<number[]> {
  if (count === 0) return []
  const query = sql<{ id: number }>`SELECT nextval(${`${table}_id_seq`}::regclass) AS id FROM generate_series(1, ${count}::int)`
  return (await query.execute(db())).rows.map((row) => row.id).sort((a, b) => a - b)
}

/** Le contenu importé est assaini avant d'entrer dans le contenu riche ; un contenu vide ne crée pas de ligne. */
async function writeRichTexts(courses: readonly { id: number; content: string | null }[], stamp: Stamp): Promise<void> {
  const rows = courses.flatMap(({ id, content }) => {
    const body = RichTextSanitizer.call(content ?? "")
    return isBlank(body) ? [] : [{ record_type: "Orm::Course", record_id: id, name: "content", body: strip(body) }]
  })
  await insert("action_text_rich_texts", rows, stamp)
}

const courseRow = (node: CourseNode): Row => ({
  slug: node.slug,
  name: node.name,
  subtitle: node.subtitle,
  level_id: node.levelId,
  series_id: node.seriesId,
  material_id: node.materialId,
  status: "draft",
  figures: node.figures,
  sheet_theme: node.sheetTheme,
})

const essentialRow = (node: EssentialNode): Row => ({
  slug: node.slug,
  course_id: node.courseId,
  name: node.name,
  subtitle: node.subtitle,
  position: node.position,
  status: "draft",
})

const notionRow = (node: NotionNode): Row => ({
  slug: node.slug,
  course_id: node.courseId,
  name: node.name,
  subtitle: null,
  position: node.position,
  status: "draft",
  sheet: node.sheet,
})

const exerciseRow = ({ id, node, courseId, position, subjectId }: LessonWide & { id: number; position: number }): Row => ({
  id,
  public_id: node.publicId,
  course_id: courseId,
  essential_id: node.essentialId,
  subject_id: subjectId,
  title: node.title,
  statement: node.statement,
  statement_blocks: node.statementBlocks,
  figure_key: node.figureKey,
  hint: node.hint,
  exercise_type: node.exerciseType,
  position,
  status: "draft",
})

/** Chaînes vides → null, critères vides retirés (ADR-0115) ; la base refuse le reste. */
const questionRow = ({ id, exerciseId, node }: { id: number; exerciseId: number; node: QuestionNode }): Row => ({
  id,
  exercise_id: exerciseId,
  position: node.position,
  content: node.content,
  explanation: node.explanation,
  question_type: node.questionType,
  numeric_tolerance: node.numericTolerance,
  image_description: node.imageDescription,
  points: node.points,
  unit: presence(node.unit ?? ""),
  starter: presence(node.starter ?? ""),
  criteria: node.criteria.map(strip).filter((criterion) => criterion !== ""),
  hint: presence(node.hint ?? ""),
})

const answerRow = (questionId: number, node: AnswerNode): Row => ({
  question_id: questionId,
  position: node.position,
  content: node.content,
  correct: node.correct,
  match_content: node.matchContent,
  blank: node.blank,
})

/** Hash#fetch et Array#fetch : une clé absente est une faute, jamais un trou dans les données. */
function fetch<Key>(ids: ReadonlyMap<Key, number>, key: Key | null): number {
  const id = key === null ? undefined : ids.get(key)
  if (id === undefined) throw new RangeError(`clé introuvable : ${JSON.stringify(key)}`)
  return id
}

function at(values: readonly number[], index: number): number {
  const value = values[index]
  if (value === undefined) throw new RangeError(`rang ${index} introuvable`)
  return value
}
