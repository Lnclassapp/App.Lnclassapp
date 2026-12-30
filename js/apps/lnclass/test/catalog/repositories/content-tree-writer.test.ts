import { databaseTransaction, db, transaction } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { type CourseNode, type ExerciseNode, NOT_DRAFT, type SubjectNode } from "@lnclass/domain/catalog/ports/content-tree-writer-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import pg from "pg"
import { describe, expect, test } from "vitest"
import { ContentTreeWriter, NotDraft } from "#server/infrastructure/catalog/repositories/content-tree-writer.ts"
import {
  answer,
  answerNode,
  assign,
  at,
  badge,
  contentAuthor,
  countOf,
  courseNode,
  courseText,
  createClassroom,
  createCourse,
  createEssential,
  createLevel,
  createMaterial,
  createSession,
  createStudent,
  defined,
  essentialNode,
  exerciseNode,
  exerciseOf,
  exercisesIn,
  figure,
  gap,
  isThere,
  notionNode,
  notionsIn,
  questionNode,
  questionsOf,
  readBy,
  row,
  rows,
  subjectNode,
  subjectsIn,
  testDatabase,
} from "./support.ts"

testDatabase()
const writer = new ContentTreeWriter()

async function scene() {
  const author = await contentAuthor()
  const taxonomy = { levelId: (await createLevel()).id, materialId: (await createMaterial()).id }
  type Input = Omit<Parameters<ContentTreeWriter["write"]>[0], "authorId" | "at">
  const write = (input: Input = {}) => writer.write({ authorId: author.id, at, ...input })
  /** Un cours et deux fiches de deux exercices. */
  const course = (slug: string, given: Partial<CourseNode> = {}) =>
    courseNode(slug, taxonomy, { essentials: [essentialNode(`${slug}-a`), essentialNode(`${slug}-b`, { position: 2 })], ...given })
  return { author, taxonomy, write, course }
}
const fiche = async () => createEssential(await createCourse())
const courseBy = async (slug: string) => defined((await rows("courses")).find((course) => course.slug === slug))
const places = async (courseId: number) => (await exercisesIn(courseId)).map(({ position, title }) => [position, title])
const EMPTY = { courses: 0, essentials: 0, exercises: 0, questions: 0, answers: 0, archived: 0 }
const CONTENTS = ["courses", "essentials", "exercises", "questions", "action_text_rich_texts"] as const

describe("write", () => {
  test(
    "écrit deux cours complets, tout en brouillon, et compte les lignes créées",
    inRollback(async () => {
      const { author, write, course } = await scene()
      const counts = await write({ courses: [course("genetique", { content: "<p>Hérédité</p>" }), course("ecologie")] })

      expect(counts).toEqual({ courses: 2, essentials: 4, exercises: 8, questions: 16, answers: 32, archived: 0 })
      const { id } = await courseBy("genetique")
      const notions = await notionsIn(id)
      expect(notions.map(({ slug }) => slug)).toEqual(["genetique-a", "genetique-b"])
      // La position est unique par leçon : les deux notions se suivent.
      const exercises = await exercisesIn(id)
      expect(exercises.map(({ position, title, essential_id }) => [position, title, essential_id])).toEqual([
        [1, "Quiz genetique-a", notions[0]?.id],
        [2, "Défi genetique-a", notions[0]?.id],
        [3, "Quiz genetique-b", notions[1]?.id],
        [4, "Défi genetique-b", notions[1]?.id],
      ])
      const second = defined((await questionsOf(defined(exercises[3])))[1])
      const answers = (await rows("answers")).filter(({ question_id }) => question_id === second.id)
      expect([second.position, second.content, ...answers.map(({ position, content, correct }) => [position, content, correct])]).toEqual([
        2,
        "Défi genetique-b Q2",
        [1, "Vrai", true],
        [2, "Faux", false],
      ])
      for (const table of ["courses", "essentials", "exercises"] as const)
        for (const written of await rows(table))
          expect(written).toMatchObject({ status: "draft", author_id: author.id, created_at: at, updated_at: at })
      expect(answers[0]?.updated_at).toEqual(at)
    }),
  )

  // ADR-0113 §4.1
  test(
    "les exercices de toute la leçon n'ont pas de notion et se placent après ceux des notions",
    inRollback(async () => {
      const { write, course } = await scene()
      const counts = await write({
        courses: [
          course("genetique", { exercises: [exerciseNode("Bilan 1"), exerciseNode("Bilan 2")] }),
          course("ecologie", { exercises: [exerciseNode("Bilan écologie")] }),
        ],
      })

      expect(counts).toEqual({ courses: 2, essentials: 4, exercises: 11, questions: 22, answers: 44, archived: 0 })
      const exercises = await exercisesIn((await courseBy("genetique")).id)
      expect(exercises.map(({ position, title }) => [position, title])).toEqual([
        [1, "Quiz genetique-a"],
        [2, "Défi genetique-a"],
        [3, "Quiz genetique-b"],
        [4, "Défi genetique-b"],
        [5, "Bilan 1"],
        [6, "Bilan 2"],
      ])
      expect(exercises.slice(4).map(({ essential_id, status }) => [essential_id, status])).toEqual([
        [null, "draft"],
        [null, "draft"],
      ])
      expect((await places((await courseBy("ecologie")).id)).at(-1)).toEqual([5, "Bilan écologie"])
      expect(await questionsOf(defined(exercises[4]))).toHaveLength(2)
    }),
  )

  test(
    "des exercices de toute la leçon dans un cours sans notion s'écrivent aussi",
    inRollback(async () => {
      const { write, course } = await scene()

      expect(await write({ courses: [course("seul", { essentials: [], exercises: [exerciseNode("Bilan")] })] })).toEqual({
        ...EMPTY,
        courses: 1,
        exercises: 1,
        questions: 2,
        answers: 4,
      })
      expect(await rows("exercises")).toMatchObject([{ position: 1, essential_id: null }])
    }),
  )

  test(
    "le contenu riche est assaini ; un contenu vide ne crée pas de ligne",
    inRollback(async () => {
      const { write, course } = await scene()
      const content = `<p onclick="x()">Hérédité <script>alert(1)</script><strong>forte</strong></p>`
      await write({ courses: [course("genetique", { content }), course("ecologie", { content: " " })] })

      expect(await courseText((await courseBy("genetique")).id)).toBe("<p>Hérédité <strong>forte</strong></p>")
      expect(await rows("action_text_rich_texts")).toHaveLength(1)
    }),
  )

  // Relevé sur Action Text : le corps stocké par l'import et celui d'un formulaire sont les mêmes, octet pour octet.
  test(
    "le corps écrit est celui qu'Action Text aurait écrit",
    inRollback(async () => {
      const { write, course } = await scene()
      const bodies = [
        ["\n  <p>Espaces autour</p>\n\n", "<p>Espaces autour</p>"],
        ["<h2>Titre</h2>\n<ul>\n<li>un</li>\n</ul>\n", "<h2>Titre</h2>\n<ul>\n<li>un</li>\n</ul>"],
        ["<p>a &amp; b &nbsp;é 😀 $\\frac{1}{2}$</p>", "<p>a &amp; b &nbsp;é 😀 $\\frac{1}{2}$</p>"],
      ] as const
      await write({ courses: bodies.map(([content], index) => course(`c${index}`, { content })) })

      for (const [index, [, body]] of bodies.entries()) expect(await courseText((await courseBy(`c${index}`)).id)).toBe(body)
    }),
  )

  test(
    "écrit des fiches dans un cours existant, ou des exercices dans une fiche existante",
    inRollback(async () => {
      const { write } = await scene()
      const target = await createCourse()
      const { id: essentialId } = await createEssential(target)
      const counts = await write({
        essentials: [essentialNode("fiche-importee", { courseId: target.id, position: 2 })],
        exercises: [exerciseNode("Isolé", { essentialId, position: 5 })],
      })

      expect(counts).toEqual({ ...EMPTY, essentials: 1, exercises: 3, questions: 6, answers: 12 })
      expect((await notionsIn(target.id)).map(({ position }) => position)).toEqual([1, 2])
      expect((await exercisesIn(target.id)).filter((exercise) => exercise.essential_id === essentialId).map(({ title }) => title)).toEqual([
        "Isolé",
      ])
    }),
  )

  test(
    "écrire des exercices seuls ne touche à aucune autre table de contenu",
    inRollback(async () => {
      const { write } = await scene()
      const essentialId = (await fiche()).id
      const before = await countOf("courses", "essentials", "action_text_rich_texts")
      await write({ exercises: [exerciseNode("Seul", { essentialId })] })

      expect(await countOf("courses", "essentials", "action_text_rich_texts")).toEqual(before)
    }),
  )

  test(
    "sans nœud, rien n'est écrit ; une ligne refusée par la base lève",
    inRollback(async () => {
      const { write, course } = await scene()
      expect(await write()).toEqual(EMPTY)

      await createCourse({ slug: "genetique" })
      await expect(transaction(() => write({ courses: [course("genetique")] }), { requiresNew: true })).rejects.toMatchObject({
        code: "23505",
      })
    }),
  )

  const existing = async () => {
    const { id } = await createCourse()
    const old = await exerciseOf(await createEssential({ id }))
    return { id, old, assignment: await assign(await createClassroom(), old) }
  }

  // Réimport (ADR-0113 §4.5) : existingId archive les exercices et leurs assignations, sans réécrire la leçon.
  test(
    "une leçon existante voit ses exercices et ses assignations actives archivés, puis remplacés",
    inRollback(async () => {
      const { taxonomy, write } = await scene()
      const { id, old, assignment } = await existing()
      const before = await countOf("courses")
      const counts = await write({ courses: [courseNode(null, taxonomy, { existingId: id, exercises: [exerciseNode("Bilan")] })] })

      expect(counts).toEqual({ ...EMPTY, exercises: 1, questions: 2, answers: 4, archived: 1 })
      expect(await row("exercises", old.id)).toMatchObject({ status: "archived", archived_at: at })
      expect(await row("classroom_assignments", assignment.id)).toMatchObject({ status: "archived", archived_at: at })
      expect(await countOf("courses")).toEqual(before)
      expect((await exercisesIn(id)).map(({ position, status }) => [position, status])).toEqual([
        [1, "archived"],
        [2, "draft"],
      ])
    }),
  )

  test(
    "une écriture qui échoue après l'archivage laisse les anciens exercices et leurs assignations intacts",
    inRollback(async () => {
      const { taxonomy, write } = await scene()
      const { id, old, assignment } = await existing()
      const publicId = newPublicId()
      const exercises = [exerciseNode("Un", { publicId }), exerciseNode("Deux", { publicId })]
      const result = await databaseTransaction.attempt(() =>
        write({ courses: [courseNode(null, taxonomy, { existingId: id, exercises })] }),
      )

      expect(result.ok).toBe(false)
      expect(await row("exercises", old.id)).toMatchObject({ status: "published", archived_at: null })
      expect(await row("classroom_assignments", assignment.id)).toMatchObject({ status: "active", archived_at: null })
    }),
  )

  // ADR-0068 §5 : un caractère mal échappé corromprait une ligne.
  test(
    "questions et propositions se relisent à l'identique, caractères spéciaux compris",
    inRollback(async () => {
      const { author, write } = await scene()
      const { id: essentialId, course_id } = await fiche()
      const tricky =
        "tab\tici, ligne\nsuivante, retour\r\nchariot, barre \\ oblique, \\N, $\\frac{1}{2}$, « guillemets » \"doubles\" 'simples', 😀"
      const questions = [
        questionNode(tricky, { answers: [answerNode(1, tricky), answerNode(2, "\\")] }),
        questionNode("Deuxième", { position: 2, explanation: "Pour\tla\nraison \\x" }),
      ]
      const counts = await write({ exercises: [exerciseNode("Échappement", { essentialId, statement: tricky, questions })] })

      expect(counts).toEqual({ ...EMPTY, exercises: 1, questions: 2, answers: 4 })
      const [exercise] = await exercisesIn(course_id)
      expect(exercise).toMatchObject({ title: "Échappement", statement: tricky, status: "draft", author_id: author.id, created_at: at })
      const written = await questionsOf(defined(exercise))
      expect(written).toMatchObject([
        { position: 1, content: tricky, explanation: null, question_type: "true_false", created_at: at },
        { position: 2, content: "Deuxième", explanation: "Pour\tla\nraison \\x", updated_at: at },
      ])
      expect(written.map(({ id }) => id)).toEqual(written.map(({ id }) => id).toSorted((a, b) => a - b))
      const answers = (await rows("answers")).filter(({ question_id }) => question_id === written[0]?.id)
      expect(answers.map(({ content, correct }) => [content, correct])).toEqual([
        [tricky, true],
        ["\\", false],
      ])
    }),
  )

  test(
    "la marge d'un nombre, le côté droit d'une paire et les critères s'écrivent ; les textes vides deviennent null (ADR-0091, 0115)",
    inRollback(async () => {
      const { write } = await scene()
      const { id: essentialId, course_id } = await fiche()
      const questions = [
        questionNode("Combien ?", { questionType: "numeric", numericTolerance: 0.1, unit: " ", answers: [answerNode(1, "3,5")] }),
        questionNode("Relie.", { position: 2, questionType: "matching", answers: [answerNode(1, "a", { matchContent: "tab\tA" })] }),
        questionNode("Rédige.", {
          position: 3,
          questionType: "written",
          answers: [],
          points: 2.5,
          criteria: [" Le plan ", " ", 'L\'"exemple", {cité}'],
        }),
      ]
      await write({ exercises: [exerciseNode("Marge", { essentialId, questions })] })

      const written = await questionsOf(defined((await exercisesIn(course_id))[0]))
      expect(written.map(({ numeric_tolerance, unit, points }) => [numeric_tolerance, unit, points])).toEqual([
        [0.1, null, 1],
        [null, null, 1],
        [null, null, 2.5],
      ])
      expect(written.map(({ criteria }) => criteria)).toEqual([[], [], ["Le plan", 'L\'"exemple", {cité}']])
      expect((await rows("answers")).map(({ match_content }) => match_content)).toEqual([null, "tab\tA"])
    }),
  )

  test(
    "le sujet en blocs d'un exercice s'écrit en JSON, sans blocs la colonne reste vide (ADR-0115)",
    inRollback(async () => {
      const { write } = await scene()
      const { id: essentialId, course_id } = await fiche()
      const statementBlocks = [
        { type: "paragraph", text: "Un énoncé avec $x$." },
        { type: "box", label: "Retenir", paragraphs: ["Texte."] },
      ]
      await write({
        exercises: [exerciseNode("Avec sujet", { essentialId, statementBlocks }), exerciseNode("Sans sujet", { essentialId })],
      })

      expect((await exercisesIn(course_id)).map(({ statement_blocks }) => statement_blocks)).toEqual([statementBlocks, null])
      // Un vrai NULL, pas un null JSON.
      expect(await db().selectFrom("exercises").select("title").where("statement_blocks", "is", null).execute()).toEqual([
        { title: "Sans sujet" },
      ])
    }),
  )

  // Un refus de la base lève : le moteur rejoue le lot élément par élément, et le cours refusé n'est jamais écrit à moitié.
  test(
    "une contrainte refusée lève et n'écrit rien du cours",
    inRollback(async () => {
      const { write, course } = await scene()
      const essentialId = (await fiche()).id
      const publicId = newPublicId()
      const exercise = (questions: ExerciseNode["questions"], given = {}) => exerciseNode("Refus", { essentialId, questions, ...given })
      for (const [code, exercises] of [
        ["23505", [exercise([], { publicId }), exercise([], { publicId })]],
        ["23505", [exercise([questionNode("Q1"), questionNode("Q1 bis")])]],
        ["23514", [exercise([questionNode("Q", { questionType: "inconnu" })])]],
        ["22001", [exercise([questionNode("Q", { answers: [answerNode(1, "x".repeat(501))] })])]],
      ] as const)
        await expect(transaction(() => write({ exercises }), { requiresNew: true })).rejects.toMatchObject({ code })

      const before = await countOf(...CONTENTS)
      const refused = essentialNode("refus", {
        exercises: [exerciseNode("Refus", { questions: [questionNode("Q", { questionType: "inconnu" })] })],
      })
      const bad = course("genetique", { content: "<p>x</p>", essentials: [refused] })
      expect((await databaseTransaction.attempt(() => write({ courses: [bad] }))).ok).toBe(false)
      expect(await countOf(...CONTENTS)).toEqual(before)
      expect(await databaseTransaction.attempt(() => write({ courses: [course("ecologie")] }))).toMatchObject({
        ok: true,
        value: { questions: 8 },
      })
    }),
  )
})

/** Une leçon au format 3 : deux notions d'un exercice, deux problèmes. */
const lessonOf = (taxonomy: { levelId: number; materialId: number }) => {
  const notions = (slug: string) => [
    notionNode("Notion 1", 1, {
      slug,
      sheet: { remember: "À retenir", method: ["a", "b"], pitfall: "Piège", figure_key: "fig" },
      exercises: [exerciseNode("Exercice Notion 1", { figureKey: "fig" })],
    }),
    notionNode("Notion 2", 2, { slug: `${slug}-b`, exercises: [exerciseNode("Exercice Notion 2")] }),
  ]
  return (slug: string, { notionSlug = `${slug}-n1`, ...given }: Partial<CourseNode> & { notionSlug?: string } = {}) =>
    courseNode(given.existingId ? null : slug, taxonomy, {
      name: `Leçon ${slug}`,
      exercises: [exerciseNode("Problème 1"), exerciseNode("Problème 2")],
      figures: [figure("fig")],
      sheetTheme: "teal",
      notions: notions(notionSlug),
      ...given,
    })
}

describe("format 3 (ADR-0116, ADR-0121)", () => {
  /** La leçon « racines » écrite, et de quoi la réécrire. */
  const written = async (given: Partial<CourseNode> = {}) => {
    const { author, taxonomy, write } = await scene()
    const lesson = lessonOf(taxonomy)
    const counts = await write({ courses: [lesson("racines", given)] })
    return { author, write, lesson, counts, course: await courseBy("racines") }
  }

  test(
    "écrit figures, thème, fiche des notions, figure des exercices, exercices de la leçon après ceux des notions",
    inRollback(async () => {
      const { counts, course } = await written()

      expect(counts).toEqual({ courses: 1, essentials: 2, exercises: 4, questions: 8, answers: 16, archived: 0 })
      expect(course).toMatchObject({ sheet_theme: "teal", figures: [figure("fig")] })
      const [notion] = await notionsIn(course.id)
      expect(notion).toMatchObject({ status: "draft", subtitle: null, sheet: { figure_key: "fig", method: ["a", "b"] } })
      const exercises = await exercisesIn(course.id)
      expect(exercises.map(({ position, title, figure_key }) => [position, title, figure_key])).toEqual([
        [1, "Exercice Notion 1", "fig"],
        [2, "Exercice Notion 2", null],
        [3, "Problème 1", null],
        [4, "Problème 2", null],
      ])
      expect(exercises[0]?.essential_id).toBe(notion?.id)
    }),
  )

  // CA-11
  test(
    "replaceDraft remplace la leçon entière, garde id, slug et auteur, et supprime séances, tentatives, badges et lacunes",
    inRollback(async () => {
      const { author, lesson, course } = await written()
      const notion = defined((await notionsIn(course.id))[0])
      const [exercise, , problem] = await exercisesIn(course.id)
      const student = await createStudent()
      const session = await createSession(student, defined(exercise), { status: "completed" })
      await answer(session, defined((await questionsOf(defined(exercise)))[0]).id)
      await badge(student, defined(exercise), session)
      const { id: knowledge_gap_id } = await gap(student, notion, session)
      await createSession(student, defined(problem), { kind: "remediation", knowledge_gap_id })
      await readBy(student, notion)
      const tree = lesson("racines", { existingId: course.id, name: "Leçon corrigée", figures: [], sheetTheme: "burgundy" })

      expect(await writer.replaceDraft({ courseId: course.id, tree })).toEqual({
        courses: 1,
        essentials: 2,
        exercises: 4,
        questions: 8,
        answers: 16,
        subjects: 0,
      })
      expect(await row("courses", course.id)).toMatchObject({
        slug: "racines",
        name: "Leçon corrigée",
        sheet_theme: "burgundy",
        figures: [],
        author_id: author.id,
        status: "draft",
      })
      expect((await notionsIn(course.id)).map(({ slug }) => slug)).toEqual(["racines-n1", "racines-n1-b"])
      expect(await isThere("essentials", notion.id)).toBe(false)
      expect((await exercisesIn(course.id)).map(({ position }) => position)).toEqual([1, 2, 3, 4])
      expect(await countOf("exercises", "questions", "answers")).toEqual([4, 8, 16])
      expect(await countOf("exercise_sessions", "question_attempts", "exercise_badges", "knowledge_gaps", "essential_reads")).toEqual([
        0, 0, 0, 0, 0,
      ])
    }),
  )

  test.for([
    ["courses", "published"],
    ["essentials", "archived"],
    ["exercises", "published"],
  ] as const)("replaceDraft refuse une leçon dont une ligne de %s est « %s », et ne supprime rien", ([table, status]) =>
    inRollback(async () => {
      const { lesson, course } = await written()
      const id = table === "courses" ? course.id : defined((await rows(table))[0]).id
      await db()
        .updateTable(table)
        .set({ status, [status === "archived" ? "archived_at" : "published_at"]: at })
        .where("id", "=", id)
        .execute()
      const before = await countOf(...CONTENTS)

      await expect(writer.replaceDraft({ courseId: course.id, tree: lesson("racines", { existingId: course.id }) })).rejects.toThrow(
        NotDraft,
      )
      expect(await countOf(...CONTENTS)).toEqual(before)
    })(),
  )

  test("NotDraft porte le nom que le moteur d'import reconnaît, et passe pour un refus de la base", async () => {
    const error = new NotDraft("la leçon n'est plus en brouillon")
    expect([error.name, error.message]).toEqual([NOT_DRAFT, "la leçon n'est plus en brouillon"])
    expect(error).toBeInstanceOf(pg.DatabaseError)
    const refused = inRollback(async () => {
      const result = await databaseTransaction.attempt(async () => {
        throw error
      })
      expect(result).toMatchObject({ ok: false, code: "conflict" })
    })
    await refused()
  })

  test(
    "replaceDraft rend unique le slug d'une notion pris par une autre leçon",
    inRollback(async () => {
      const { write, lesson, course } = await written()
      await write({ courses: [lesson("autre", { notionSlug: "pris" })] })
      await writer.replaceDraft({ courseId: course.id, tree: lesson("racines", { existingId: course.id, notionSlug: "pris" }) })

      expect((await notionsIn(course.id)).map(({ slug }) => slug)).toEqual(["pris-2", "pris-b-2"])
    }),
  )

  test(
    "écrit les sujets d'une leçon neuve : numérotés de 1, exercices sans notion après ceux de la leçon, indice à l'identique",
    inRollback(async () => {
      const hint = "Pense à\tl'unité,\nrelis l'énoncé \\ <b>"
      const first = subjectNode("Sujet A", { exercises: [exerciseNode("A1", { hint }), exerciseNode("A2")] })
      const { counts, course } = await written({ subjects: [first, subjectNode("Sujet B", { exercises: [exerciseNode("B1")] })] })

      expect(counts).toEqual({ courses: 1, essentials: 2, exercises: 7, questions: 14, answers: 28, archived: 0 })
      const subjects = await subjectsIn(course.id)
      expect(subjects.map(({ position, title, notions }) => [position, title, notions])).toEqual([
        [1, "Sujet A", "Thalès · proportionnalité"],
        [2, "Sujet B", "Thalès · proportionnalité"],
      ])
      const [a, b] = subjects
      const exercises = await exercisesIn(course.id)
      expect(exercises.map(({ subject_id }) => subject_id)).toEqual([null, null, null, null, a?.id, a?.id, b?.id])
      expect(exercises.map((exercise) => exercise.hint)).toEqual([null, null, null, null, hint, null, null])
      expect(exercises.slice(4).map(({ essential_id }) => essential_id)).toEqual([null, null, null])
    }),
  )

  test(
    "un indice d'exercice de notion s'écrit aussi, une leçon sans sujet n'écrit aucune ligne de sujet",
    inRollback(async () => {
      const { course } = await written({ notions: [notionNode("Notion 1", 1, { exercises: [exerciseNode("E", { hint: "Un indice" })] })] })

      expect((await exercisesIn(course.id)).map(({ hint }) => hint)).toEqual(["Un indice", null, null])
      expect(await countOf("subjects")).toEqual([0])
    }),
  )

  test(
    "des sujets de deux leçons s'écrivent chacun dans la leçon de leur nœud",
    inRollback(async () => {
      const { taxonomy, write } = await scene()
      const lesson = lessonOf(taxonomy)
      const titled = (...titles: string[]) => ({ subjects: titles.map((title) => subjectNode(title)) })
      await write({ courses: [lesson("une", titled("U1")), lesson("deux", titled("D1", "D2"))] })

      const titles = async (slug: string) => (await subjectsIn((await courseBy(slug)).id)).map(({ position, title }) => [position, title])
      expect(await titles("une")).toEqual([[1, "U1"]])
      expect(await titles("deux")).toEqual([
        [1, "D1"],
        [2, "D2"],
      ])
    }),
  )

  test(
    "replaceDraft réécrit les sujets de la leçon et rend leur nombre ; sans sujet, il supprime les anciens",
    inRollback(async () => {
      const { lesson, course } = await written({ subjects: [subjectNode("Ancien 1"), subjectNode("Ancien 2")] })
      const courseId = course.id
      const exercises = [exerciseNode("N1", { hint: "Nouvel indice" }), exerciseNode("N2")]
      const tree = lesson("racines", { existingId: courseId, subjects: [subjectNode("Nouveau", { courseId, exercises })] })

      expect(await writer.replaceDraft({ courseId, tree })).toEqual({
        courses: 1,
        essentials: 2,
        exercises: 6,
        questions: 12,
        answers: 24,
        subjects: 1,
      })
      expect((await subjectsIn(courseId)).map(({ position, title }) => [position, title])).toEqual([[1, "Nouveau"]])
      expect((await exercisesIn(courseId))[4]).toMatchObject({
        position: 5,
        hint: "Nouvel indice",
        subject_id: (await subjectsIn(courseId))[0]?.id,
      })

      const without = await writer.replaceDraft({ courseId, tree: lesson("racines", { existingId: courseId }) })
      expect(without.subjects).toBe(0)
      expect(await countOf("subjects", "exercises")).toEqual([0, 4])
    }),
  )

  test.for<[string, string, SubjectNode]>([
    ["un indice", "23514", subjectNode("Sujet", { exercises: [exerciseNode("E", { hint: "x".repeat(401) })] })],
    ["des notions", "23514", subjectNode("Sujet", { notions: "n".repeat(601) })],
    ["un titre", "22001", subjectNode("S".repeat(201), { exercises: [exerciseNode("E")] })],
  ])("la base refuse %s trop long, et rien du cours n'est écrit", ([, code, subject]) =>
    inRollback(async () => {
      const { taxonomy, write } = await scene()
      const course = lessonOf(taxonomy)("racines", { subjects: [subject] })

      await expect(transaction(() => write({ courses: [course] }), { requiresNew: true })).rejects.toMatchObject({ code })
      expect(await countOf("courses", "subjects", "exercises")).toEqual([0, 0, 0])
    })(),
  )
})
