import { beforeEach, describe, expect, it } from "vitest"
import type { ImportError } from "../../../src/catalog/entities/import-error.ts"
import { ImportItem } from "../../../src/catalog/entities/import-item.ts"
import { ImportKind } from "../../../src/catalog/entities/import-kind.ts"
import { courseKey } from "../../../src/catalog/ports/course-repository-port.ts"
import { ImportCourseTree, type ReplaceMode } from "../../../src/catalog/use-cases/import-course-tree.ts"
import { failure } from "../../../src/shared/result.ts"
import type { TransactionPort } from "../../../src/shared/transaction-port.ts"
import { FakeTransaction, stub, student, team } from "../../school/fakes.ts"
import { at, exercisesOf, FakeLibrary, FakeRunReports, first, NOW, runEngine, taxonomyPort } from "../fakes.ts"
import {
  courseTree,
  type Exercise,
  exercise,
  figure,
  type Lesson,
  lesson,
  lessonOfThree,
  notion,
  numericQuestion,
  type Question,
  question,
  subject,
  thalesLesson,
} from "../lesson-documents.ts"

const LEVEL_3EME = 4
const LEVEL_TLE = 7
const MATHS = 202
const SERIES_D = 105
const ROOT = "courses[0]"

let library: FakeLibrary
beforeEach(() => {
  library = new FakeLibrary()
})

const adapter = (replace?: ReplaceMode) =>
  new ImportCourseTree({
    courses: library.courses,
    essentials: library.essentials,
    taxonomy: taxonomyPort(),
    writer: library.writer,
    ...(replace && { replace }),
  })
const validate = async (root: unknown, replace?: ReplaceMode) => {
  const importer = adapter(replace)
  const context = await importer.prepare({ target: null })
  return importer.validateRoot({ root, path: ROOT, context: context.with({ data: { ...context.data, version: 3 } }) })
}
const planOf = async (root: unknown, replace?: ReplaceMode) => {
  const { plan, errors } = await validate(root, replace)
  if (plan === null) throw new Error(`leçon refusée : ${JSON.stringify(errors)}`)
  return plan
}
const pairs = (errors: readonly ImportError[]) => errors.map(({ path, code }) => [path.replace(`${ROOT}.`, ""), code])
const errorsOf = async (root: unknown) => pairs((await validate(root)).errors)

/** Un envoi d'une leçon ou plus, joué par le vrai moteur ; le schéma a son propre test. */
const run = async (roots: readonly unknown[], { replace, version = 3, transaction = new FakeTransaction() }: RunOptions = {}) => {
  const reports = new FakeRunReports({ kind: "course_tree" })
  await runEngine({
    adapter: adapter(replace),
    reports,
    files: [{ name: "lecon.json", content: JSON.stringify(courseTree(roots, version)) }],
    transaction,
  })
  const { status, importedCount, skippedCount, errorCount, details, importErrors } = reports.report
  return { status, counts: [importedCount, skippedCount, errorCount], details, errors: importErrors }
}
type RunOptions = { replace?: ReplaceMode; version?: number; transaction?: TransactionPort }
const stored = () => first(library.lessons)

/** Une leçon valide, abîmée par le test. */
const edited = (change: (root: ReturnType<typeof lesson>) => void, root = lesson()) => {
  change(root)
  return root
}
const notionExercise = (root: Lesson, index = 0): Exercise => {
  const { exercise: found } = at(root.notions, index)
  if (found === undefined || Array.isArray(found)) throw new Error("un seul exercice attendu")
  return found
}
type Expected = readonly (readonly [string, string])[]

describe("ImportCourseTree : le contrat et le type", () => {
  it("le type est la version 3, retire les anciens formats, et appartient à l'équipe de contenu", () => {
    const kind = ImportKind.fetch("course_tree")

    expect([kind.version, kind.legacyVersions]).toEqual([3, []])
    expect([3, 2, 1].map((version) => kind.accepts(version))).toEqual([true, false, false])
    expect([team("content"), student()].map((actor) => kind.authorize({ actor }).ok)).toEqual([true, false])
    expect(ImportCourseTree.KIND).toBe("course_tree")
  })

  it("respecte le contrat des importeurs : aucune cible, et validateRoot n'écrit rien", async () => {
    expect((await adapter().resolveTarget()).ok).toBe(true)
    expect(await validate(lesson())).toBeInstanceOf(ImportItem)
    expect(library.lessons).toEqual([])
  })

  it("le mode par défaut ne remplace que les brouillons ; un mode inconnu est une erreur de programmation", () => {
    expect(adapter().replaceMode).toBe("draft")
    expect(() => adapter("tout" as ReplaceMode)).toThrow(RangeError)
  })

  it.each([1, 2])("CA-1 : un fichier de version %i est refusé entier comme retiré, et aucune leçon n'est créée", async (version) => {
    const { status, errors } = await run([lesson()], { version })

    expect([status, errors.map(({ path, code }) => [path, code])]).toEqual(["rejected", [["version", "format_retired"]]])
    expect(library.lessons).toEqual([])
  })
})

describe("ImportCourseTree : le plan d'une leçon valide", () => {
  it("CA-2 : notions, fiches, figures, thème, slugs et clé", async () => {
    const root = lessonOfThree({ theme: "burgundy" })
    const item = await validate(root)
    const node = await planOf(root)

    expect([node.slug, node.name, node.subtitle, node.sheetTheme, node.existingId]).toEqual([
      "racines-carrees",
      "Racines carrées",
      "Calculer et simplifier",
      "burgundy",
      null,
    ])
    expect(node.figures.map(({ key }) => key)).toEqual(["triangle-thales", "carre-aire"])
    expect(node.notions.map(({ slug, position }) => [slug, position])).toEqual([
      ["racines-carrees-simplifier", 1],
      ["racines-carrees-additionner", 2],
      ["racines-carrees-multiplier", 3],
    ])
    const { remember, method, example, pitfall } = first(root.notions)
    expect(first(node.notions).sheet).toEqual({ remember, method, example, pitfall, figure_key: "triangle-thales" })
    expect(at(node.notions, 2).sheet.figure_key).toBeNull()

    const [own] = first(node.notions).exercises
    expect([own?.figureKey, own?.publicId.length, own?.essentialId, own?.statementBlocks]).toEqual(["triangle-thales", 14, null, null])
    expect(node.notions.map(({ exercises }) => first(exercises).questions.length)).toEqual([5, 5, 5])
    expect(node.exercises.map(({ title }) => title)).toEqual(["Problème 1", "Problème 2", "Problème 3", "Problème 4"])
    expect(node.subjects).toEqual([])
    expect(item.key).toBe(courseKey("racinescarrees", { levelId: LEVEL_3EME, materialId: MATHS, seriesId: null }))
  })

  it("sans thème, la leçon est bleue", async () => {
    const { theme: _, ...root } = lesson()
    expect((await planOf(root)).sheetTheme).toBe("blue")
  })

  it("une leçon d'un niveau à série porte la série, dans son plan et dans sa clé", async () => {
    const root = lesson({ level_name: "Tle", series_name: "D" })

    expect((await planOf(root)).seriesId).toBe(SERIES_D)
    expect((await validate(root)).key).toBe(courseKey("Racines carrées", { levelId: LEVEL_TLE, materialId: MATHS, seriesId: SERIES_D }))
  })

  it("deux leçons d'un même envoi, ou une leçon et la base, ne partagent jamais un slug", async () => {
    await run([lesson({ subtitle: "Une" }), lesson({ level_name: "Tle", series_name: "D" })])
    await run([lesson({ level_name: "Tle", series_name: "C" })])

    const slugs = library.lessons.map(({ slug }) => slug)
    expect([new Set(slugs).size, slugs[0]]).toEqual([3, "racines-carrees"])
    expect(new Set(library.lessons.flatMap(({ node }) => node.notions.map(({ slug }) => slug))).size).toBe(6)
  })

  it("une notion porte un exercice (objet ou liste) ou deux (liste), dans l'ordre", async () => {
    const root = edited(({ notions }) => {
      first(notions).exercise = [exercise("Premier"), exercise("Second")]
      at(notions, 1).exercise = [exercise("Seul")]
    })

    expect((await planOf(root)).notions.map(({ exercises }) => exercises.map(({ title }) => title))).toEqual([
      ["Premier", "Second"],
      ["Seul"],
    ])
  })

  it("CA-9 : les indices sont nettoyés, les sujets numérotés à partir de 1, leurs exercices dans l'ordre", async () => {
    const root = thalesLesson()
    notionExercise(root).hint = "  Pense à factoriser par un carré parfait.  "
    const { hint: _, ...withoutHint } = notionExercise(root, 1)
    at(root.notions, 1).exercise = withoutHint
    const node = await planOf(root)

    expect(node.notions.map(({ exercises }) => first(exercises).hint)).toEqual(["Pense à factoriser par un carré parfait.", null])
    expect(node.exercises.map(({ hint }) => hint)).toEqual([null, null, null, null])
    expect(node.subjects.map(({ position, title, notions, courseId }) => [position, title, notions, courseId])).toEqual(
      [1, 2, 3].map((rank) => [rank, `Sujet ${rank} · Thalès`, "Thalès · proportionnalité", null]),
    )
    expect(node.subjects.map(({ exercises }) => exercises.length)).toEqual([4, 4, 4])
    expect(at(node.subjects, 1).exercises.map(({ title, essentialId }) => [title, essentialId])).toEqual(
      [1, 2, 3, 4].map((rank) => [`Sujet 2 · Thalès · exercice ${rank}`, null]),
    )
  })

  it("un texte piégé est gardé brut, jamais assaini : l'échappement est au rendu", async () => {
    const trap = "<script>alert('x')</script><b>gras</b>"
    const trapped = subject(trap, { notions: trap })
    first(trapped.exercises).hint = trap
    const [planned] = (await planOf(lesson({ subjects: [trapped] }))).subjects

    expect([planned?.title, planned?.notions, planned?.exercises[0]?.hint]).toEqual([trap, trap, trap])
  })
})

describe("ImportCourseTree : les refus, chacun à son chemin", () => {
  const many = (count: number) => Array.from({ length: count }, (_, index) => exercise(`Problème ${index}`))
  const explained = (explanation: string) =>
    edited(({ exercises }) => {
      first(first(exercises).questions).explanation = explanation
    })

  it.each<[string, () => unknown, Expected]>([
    // CA-3 (amendé le 2026-10-31) : une notion porte un ou deux exercices.
    [
      "une notion sans exercice",
      () => edited(({ notions }) => void delete at(notions, 1).exercise),
      [["notions[1].exercise", "essential_exercise_count"]],
    ],
    [
      "une notion à trois exercices",
      () =>
        edited(({ notions }) => {
          first(notions).exercise = many(3)
        }),
      [["notions[0].exercise", "essential_exercise_count"]],
    ],
    [
      "une notion à la liste d'exercices vide",
      () =>
        edited(({ notions }) => {
          first(notions).exercise = []
        }),
      [["notions[0].exercise", "essential_exercise_count"]],
    ],
    [
      "un exercice de la liste, à son rang",
      () =>
        edited(({ notions }) => {
          first(notions).exercise = [exercise("Bon"), { ...exercise("Court"), questions: [question(1), question(2)] }]
        }),
      [["notions[0].exercise[1].questions", "too_few_questions"]],
    ],
    ["CA-4 : 3 problèmes", () => lesson({ exercises: many(3) }), [["exercises", "lesson_exercise_count"]]],
    ["CA-4 : 5 problèmes", () => lesson({ exercises: many(5) }), [["exercises", "lesson_exercise_count"]]],
    [
      "CA-5 : 4 questions, dans une notion",
      () => edited((root) => void notionExercise(root, 1).questions.pop()),
      [["notions[1].exercise.questions", "too_few_questions"]],
    ],
    [
      "CA-5 : 4 questions, dans un problème",
      () => edited(({ exercises }) => void at(exercises, 2).questions.pop()),
      [["exercises[2].questions", "too_few_questions"]],
    ],
    [
      "CA-5 : aucune question",
      () =>
        edited(({ exercises }) => {
          first(exercises).questions = []
        }),
      [["exercises[0].questions", "too_few_questions"]],
    ],
    [
      "CA-5 : 31 questions",
      () =>
        edited(({ exercises }) => {
          first(exercises).questions = Array.from({ length: 31 }, (_, index) => question(index + 1))
        }),
      [["exercises[0].questions", "invalid_count"]],
    ],
    [
      "CA-6 : une correction vide",
      () =>
        edited((root) => {
          at(notionExercise(root).questions, 1).explanation = "   "
        }),
      [["notions[0].exercise.questions[1].explanation", "blank"]],
    ],
    ["CA-6 : une correction trop courte", () => explained("Trop court."), [["exercises[0].questions[0].explanation", "too_short"]]],
    ["CA-6 : une correction trop longue", () => explained("a".repeat(2_001)), [["exercises[0].questions[0].explanation", "too_long"]]],
    [
      "CA-7 : une méthode de 4 étapes, un exemple de 3",
      () => edited(({ notions }) => void at(notions, 1).method.push("Vérifier le résultat.")),
      [["notions[1].example.steps", "example_steps_mismatch"]],
    ],
    [
      "un texte de fiche vide",
      () =>
        edited(({ notions }) => {
          first(notions).pitfall = "  "
        }),
      [["notions[0].pitfall", "blank"]],
    ],
    [
      "une méthode d'une seule étape",
      () =>
        edited(({ notions }) => {
          first(notions).method = ["Seule étape."]
        }),
      [
        ["notions[0].method", "invalid_count"],
        ["notions[0].example.steps", "example_steps_mismatch"],
      ],
    ],
    [
      "un nom de notion répété",
      () =>
        edited(({ notions }) => {
          at(notions, 1).name = " SIMPLIFIER une racine carrée "
        }),
      [["notions[1].name", "invalid_value"]],
    ],
    // CA-8, et ce que le navigateur refuserait.
    [
      "une figure sans un paramètre obligatoire",
      () => lesson({ figures: [{ ...figure(), kind: "coordinate_plane", params: { xmin: -5, xmax: 5, ymin: -5 } }] }),
      [["figures[0].params.ymax", "figure_invalid"]],
    ],
    [
      "une figure aux bornes inversées",
      () => lesson({ figures: [{ ...figure(), kind: "number_line", params: { min: 5, max: 1, step: 1 } }] }),
      [["figures[0].params.max", "figure_invalid"]],
    ],
    [
      "une figure hors bornes",
      () =>
        lesson({
          figures: [
            {
              ...figure(),
              params: {
                ...figure().params,
                points: [
                  { id: "A", x: 99, y: 0 },
                  { id: "B", x: 8, y: 0 },
                  { id: "C", x: 0, y: 6 },
                ],
              },
            },
          ],
        }),
      [["figures[0].params.points[0].x", "figure_invalid"]],
    ],
    [
      "une figure d'un genre inconnu",
      () => lesson({ figures: [{ ...figure(), kind: "hologram" }] }),
      [["figures[0].kind", "figure_invalid"]],
    ],
    [
      "une figure sans vraie description",
      () => lesson({ figures: [{ ...figure(), description: "Courte." }] }),
      [["figures[0].description", "figure_invalid"]],
    ],
    ["deux figures de même clé", () => lesson({ figures: [figure(), figure()] }), [["figures[1].key", "figure_invalid"]]],
    // CA-9
    [
      "une notion qui cite une figure absente",
      () =>
        edited(({ notions }) => {
          first(notions).figure = "absente"
        }),
      [["notions[0].figure", "figure_missing"]],
    ],
    [
      "un problème qui cite une figure absente",
      () =>
        edited(({ exercises }) => {
          first(exercises).figure = "absente"
        }),
      [["exercises[0].figure", "figure_missing"]],
    ],
    [
      "un exercice de notion qui cite une figure absente",
      () =>
        edited((root) => {
          notionExercise(root, 1).figure = "absente"
        }),
      [["notions[1].exercise.figure", "figure_missing"]],
    ],
    [
      "un référentiel inconnu, jamais créé",
      () => lesson({ level_name: "Terminale", material_name: "Astronomie", series_name: "Z" }),
      [
        ["level_name", "unknown_level"],
        ["material_name", "unknown_material"],
        ["series_name", "unknown_series"],
      ],
    ],
    ["un problème qui n'est pas un objet", () => ({ ...lesson(), exercises: [5, ...many(3)] }), [["exercises[0]", "schema"]]],
    [
      "un exercice sans énoncé",
      () =>
        edited(({ exercises }) => {
          at(exercises, 1).statement = "  "
        }),
      [["exercises[1].statement", "blank"]],
    ],
    [
      "une question mal construite, comme dans les autres imports",
      () =>
        edited(({ exercises }) => {
          for (const answer of first(first(exercises).questions).answers) answer.correct = true
        }),
      [["exercises[0].questions[0].answers", "question_structure"]],
    ],
  ])("%s", async (_, build, expected) => {
    expect(await errorsOf(build())).toEqual(expected)
  })

  it("une racine qui n'est pas un objet est une erreur de schéma, sans lever", async () => {
    for (const root of ["lecon", null, []]) {
      expect((await validate(root)).errors.map(({ path, code }) => [path, code])).toEqual([[ROOT, "schema"]])
    }
  })

  it("une figure ou une notion qui n'est pas un objet est refusée à son chemin, sans lever", async () => {
    expect(await errorsOf({ ...lesson(), figures: ["x", figure()] })).toContainEqual(["figures[0]", "figure_invalid"])
    expect(await errorsOf({ ...lesson(), notions: ["x", notion("Simplifier")] })).toContainEqual(["notions[0]", "schema"])
  })

  it.each([["x"], [null], [5], [["Simplifier"]]])(
    "deux notions valant %j : une erreur chacune, rien d'autre, sans lever",
    async (value) => {
      expect(await errorsOf({ ...lesson(), notions: [value, notion("Simplifier"), value] })).toEqual([
        ["notions[0]", "schema"],
        ["notions[2]", "schema"],
      ])
    },
  )

  it("chaque refus nomme ce qu'il faut corriger", async () => {
    const missing = edited(({ notions }) => void delete at(notions, 1).exercise)
    const short = edited((root) => void notionExercise(root, 1).questions.pop())
    const far = lesson({ figures: [{ ...figure(), kind: "coordinate_plane", params: { xmin: -5, xmax: 5, ymin: -5 } }] })
    const absent = edited(({ notions }) => {
      first(notions).figure = "absente"
    })
    const params = async (root: unknown) => first((await validate(root)).errors).params

    expect(await params(missing)).toEqual({ course: "Racines carrées", name: "Calculer avec des racines", count: 0 })
    expect(await params(lesson({ exercises: many(3) }))).toEqual({ course: "Racines carrées", count: 3, expected: 4 })
    expect(await params(short)).toEqual({ title: "Exercice sur Calculer avec des racines", count: 4, min: 5 })
    expect(await params(far)).toEqual({ param: "ymax" })
    expect(await params(lesson({ figures: [figure(), figure()] }))).toEqual({ param: "key" })
    expect(await params(absent)).toEqual({ key: "absente" })
  })
})

describe("ImportCourseTree : les sujets de devoir (ADR-0121 §4, CA-9)", () => {
  const long = (size: number) => "é".repeat(size)
  const refused = async (value: unknown) => errorsOf({ ...lesson(), subjects: value })
  const withExercise = (changes: object, title = "S") => {
    const { exercises, ...rest } = subject(title)
    return { ...rest, exercises: exercises.map((item, index) => (index === 0 ? { ...item, ...changes } : item)) }
  }

  it.each<[string, unknown, Expected[number]]>([
    ["un indice vide", withExercise({ hint: "  " }), ["exercises[0].hint", "blank"]],
    ["un indice de 401 caractères", withExercise({ hint: long(401) }), ["exercises[0].hint", "too_long"]],
    ["un titre vide", subject(" "), ["title", "blank"]],
    ["un titre de 201 caractères", { ...subject("S"), title: long(201) }, ["title", "too_long"]],
    ["des notions vides", subject("S", { notions: " " }), ["notions", "blank"]],
    ["des notions de 601 caractères", subject("S", { notions: long(601) }), ["notions", "too_long"]],
    ["aucun exercice", subject("S", { exercises: 0 }), ["exercises", "blank"]],
    ["pas de clé exercises", { title: "S", notions: "N" }, ["exercises", "blank"]],
    ["11 exercices", subject("S", { exercises: 11 }), ["exercises", "too_many_subject_exercises"]],
    ["un exercice lié à une notion", withExercise({ notion: "Simplifier" }), ["exercises[0].notion", "subject_exercise_with_notion"]],
    // Une notion d'un autre type compte aussi : l'exercice d'un sujet n'en porte aucune.
    ...[5, 0, true, ["Simplifier"], { name: "Simplifier" }].map(
      (notion) =>
        [
          `un exercice lié à la notion ${JSON.stringify(notion)}`,
          withExercise({ notion }),
          ["exercises[0].notion", "subject_exercise_with_notion"],
        ] as [string, unknown, Expected[number]],
    ),
    // Un type inattendu est refusé, jamais converti.
    ["un titre nombre", { ...subject("S"), title: 12 }, ["title", "schema"]],
    ["un titre liste", { ...subject("S"), title: ["S"] }, ["title", "schema"]],
    ["des notions objet", { ...subject("S"), notions: { a: 1 } }, ["notions", "schema"]],
    ["des exercices texte", { ...subject("S"), exercises: "x" }, ["exercises", "schema"]],
    ["un exercice nombre", { ...subject("S"), exercises: [3] }, ["exercises[0]", "schema"]],
    ...[5, ["x"], { a: 1 }, true].map(
      (hint) =>
        [`un indice ${JSON.stringify(hint)}`, withExercise({ hint }), ["exercises[0].hint", "schema"]] as [
          string,
          unknown,
          Expected[number],
        ],
    ),
  ])("refuse %s", async (_, value, [path, code]) => {
    expect(await refused([value])).toEqual([[`subjects[0].${path}`, code]])
  })

  it("refuse une clé subjects d'un autre type, un sujet qui n'est pas un objet, et plus de 10 sujets", async () => {
    expect(await refused("Sujet 1")).toEqual([["subjects", "schema"]])
    expect(await refused({ title: "S" })).toEqual([["subjects", "schema"]])
    expect(await refused([["Sujet 1"]])).toEqual([["subjects[0]", "schema"]])
    const subjects = Array.from({ length: 11 }, (_, index) => subject(`S${index}`, { exercises: 1 }))
    expect(await refused(subjects)).toEqual([["subjects", "too_many_subjects"]])
    expect(await refused(subjects.slice(1))).toEqual([])
  })

  it.each<[string, unknown]>([
    ["aucun sujet (null)", null],
    ["aucun sujet (liste vide)", []],
    ["10 exercices", [subject("S", { exercises: 10 })]],
    ["une notion vide", [withExercise({ notion: "  " })]],
    ...[null, false, [], {}].map((notion) => [`une notion ${JSON.stringify(notion)}`, [withExercise({ notion })]] as [string, unknown]),
    ["un indice null", [withExercise({ hint: null })]],
    ["les bornes exactes", [{ ...withExercise({ hint: long(400) }), title: long(200), notions: long(600) }]],
  ])("accepte %s", async (_, value) => {
    expect(await refused(value)).toEqual([])
  })

  it("l'indice d'un exercice de notion a les mêmes bornes", async () => {
    const root = edited((item) => {
      notionExercise(item).hint = long(401)
    })
    expect(await errorsOf(root)).toEqual([["notions[0].exercise.hint", "too_long"]])
  })

  it("chaque refus nomme le sujet, ou la leçon", async () => {
    const params = async (subjects: unknown[]) => first((await validate({ ...lesson(), subjects })).errors).params
    const bad = withExercise({ notion: "Simplifier" }, "Sujet 2 · Pythagore")

    expect(await params([subject("Sujet 1 · Thalès"), bad])).toEqual({ subject: "Sujet 2 · Pythagore" })
    expect(await params([subject("Sujet large", { exercises: 11 })])).toEqual({ subject: "Sujet large", max: 10 })
    expect(await params(Array(11).fill(subject("S")))).toEqual({ course: "Racines carrées", max: 10 })
  })
})

describe("ImportCourseTree : l'entraînement et les cases (ADR-0119)", () => {
  const practice = (changes: Partial<Question> = {}) => ({
    statement: "Les droites (MN) et (BC) sont parallèles.",
    questions: [{ ...numericQuestion(), hint: "Écris l'égalité des trois rapports.", ...changes }],
  })
  const lessonWith = (value: ReturnType<typeof practice>) =>
    edited((root) => {
      first(root.notions).practice = value
      const own = first(notionExercise(root).questions)
      own.hint = "Pense à additionner."
      for (const answer of own.answers) answer.blank = 0
    })

  it("le plan porte l'entraînement tel que reçu, l'indice et les cases ; sans entraînement, pas de clé practice", async () => {
    const { notions } = await planOf(lessonWith(practice()))
    const questions = first(first(notions).exercises).questions

    expect(first(notions).sheet.practice).toEqual(practice())
    expect(at(notions, 1).sheet).not.toHaveProperty("practice")
    expect([questions[0]?.hint, questions.at(-1)?.hint]).toEqual(["Pense à additionner.", null])
    expect(questions[0]?.answers.map(({ blank }) => blank)).toEqual([0, 0])
  })

  it("une question d'entraînement mal construite, ou plus de six questions, sont refusées", async () => {
    expect(await errorsOf(lessonWith(practice({ explanation: "court" })))).toEqual([
      ["notions[0].practice.questions[0].explanation", "too_short"],
    ])
    const seven = { ...practice(), questions: Array(7).fill(first(practice().questions)) }
    expect(await errorsOf(lessonWith(seven))).toEqual([["notions[0].practice.questions", "invalid_count"]])
  })

  it("un brouillon réimporté reçoit le nouvel entraînement", async () => {
    await run([lessonWith(practice())])
    await run([lessonWith({ ...practice(), statement: "Autre énoncé." })])

    expect(first(stored().node.notions).sheet.practice).toMatchObject({ statement: "Autre énoncé." })
  })

  const cases = (...texts: string[][]) => texts.flatMap((accepted, blank) => accepted.map((content) => ({ content, correct: true, blank })))
  it.each<[string, Partial<Question>, string[]]>([
    [
      "une question à 3 cases, chacune avec ses réponses, est acceptée",
      { question_type: "fill_blank", content: "___ , ___ et ___", answers: cases(["a"], ["b", "c"], ["d"]) },
      [],
    ],
    [
      "une case sans réponse acceptée",
      { question_type: "fill_blank", content: "___ , ___ et ___", answers: cases(["a"], [], ["c"]) },
      ["blank_without_answer"],
    ],
    [
      "un nombre de ___ différent du nombre de cases",
      { question_type: "fill_blank", content: "___ et ___", answers: cases(["a"], ["b"], ["c"]) },
      ["blank_markers_mismatch"],
    ],
  ])("CA-13 : %s", async (_, changes, rules) => {
    const root = edited((item) => void Object.assign(first(notionExercise(item).questions), changes))
    const { errors } = await validate(root)

    expect(errors.map(({ path, params }) => [path, params.rule])).toEqual(
      rules.map((rule) => [`${ROOT}.notions[0].exercise.questions[0].answers`, rule]),
    )
  })

  it("CA-13 : une case au-delà de la première, sur un type à une seule case, est refusée", async () => {
    const answers = [
      { content: "a", correct: true, blank: 1 },
      { content: "b", correct: false },
    ]
    const root = edited((item) => void Object.assign(first(notionExercise(item).questions), { answers }))

    expect((await validate(root)).errors.map(({ params }) => params.rule)).toContain("blank_not_allowed")
  })
})

describe("ImportCourseTree : écrire et remplacer, par le moteur", () => {
  const PUBLISHED = [[ROOT, "lesson_already_published"]]
  const reported = (errors: readonly ImportError[]) => errors.map(({ path, code }) => [path, code])

  it("CA-2 : une leçon est écrite avec ses 3 notions et ses 7 exercices, et le rapport compte ses lignes", async () => {
    const { status, counts, details } = await run([lessonOfThree()])

    expect([status, counts]).toEqual(["completed", [1, 0, 0]])
    expect(details).toEqual({ essentials_created: 3, exercises_created: 7, questions_created: 35, answers_created: 70 })
    expect([stored().slug, stored().node.notions.length, exercisesOf(stored().node).length]).toEqual(["racines-carrees", 3, 7])
  })

  it("CA-9 : une leçon à 3 sujets les compte au rapport ; réimportée, ses sujets sont remplacés et recomptés", async () => {
    const created = await run([thalesLesson()])
    expect(created.details).toEqual({
      essentials_created: 2,
      exercises_created: 18,
      questions_created: 90,
      answers_created: 180,
      subjects_created: 3,
    })

    const root = thalesLesson({ subjects: [subject("Sujet unique", { exercises: 2 })] })
    expect((await planOf(root)).subjects.map(({ courseId }) => courseId)).toEqual([1])
    expect((await run([root])).details).toMatchObject({ subjects_created: 1, exercises_created: 8 })
    expect(stored().node.subjects.map(({ title }) => title)).toEqual(["Sujet unique"])
  })

  it("une leçon refusée n'écrit rien ; les autres du fichier s'importent, et l'erreur garde son rang", async () => {
    const broken = edited(({ notions }) => void at(notions, 1).method.push("Vérifier."), lesson({ name: "Autre" }))
    const { counts, errors } = await run([lesson(), broken])

    expect(counts).toEqual([1, 0, 1])
    expect(reported(errors)).toEqual([["courses[1].notions[1].example.steps", "example_steps_mismatch"]])
    expect(library.lessons.map(({ node }) => node.name)).toEqual(["Racines carrées"])
  })

  it("la même leçon deux fois dans un fichier est importée une fois et comptée ignorée", async () => {
    expect((await run([lesson(), lesson()])).counts).toEqual([1, 1, 0])
    expect(library.lessons).toHaveLength(1)
  })

  it("CA-11 : un brouillon réimporté est remplacé entier, garde son id et son slug", async () => {
    await run([lesson()])
    const corrected = edited(({ notions }) => {
      first(notions).remember = "Un énoncé corrigé."
    }, lessonOfThree())
    expect((await validate(corrected)).key).toBe(
      `replace:${courseKey("Racines carrées", { levelId: LEVEL_3EME, materialId: MATHS, seriesId: null })}`,
    )
    const { counts, details } = await run([corrected])

    expect(counts).toEqual([1, 0, 0])
    expect(details).toEqual({ essentials_created: 3, exercises_created: 7, questions_created: 35, answers_created: 70 })
    expect(library.lessons).toHaveLength(1)
    expect([stored().id, stored().slug, stored().node.figures.length]).toEqual([1, "racines-carrees", 2])
    expect(first(stored().node.notions).sheet.remember).toBe("Un énoncé corrigé.")
  })

  it.each(["published", "archived"] as const)("CA-10 : une leçon %s est refusée avec son nom, et rien n'en change", async (status) => {
    await run([lesson()])
    library.publish(status)
    const before = stored().node
    const { counts, errors } = await run([lesson({ subtitle: "Nouveau" })])

    expect([counts, reported(errors)]).toEqual([[0, 0, 1], PUBLISHED])
    expect(first(errors).params).toEqual({ course: "Racines carrées" })
    expect(stored().node).toBe(before)
  })

  it("un brouillon dont un seul exercice est publié n'est pas remplacé", async () => {
    await run([lesson()])
    stored().contents[3] = "published"

    expect(reported((await run([lesson()])).errors)).toEqual(PUBLISHED)
  })

  it.each<[string, () => void]>([
    ["publiée", () => library.publish()],
    [
      "dont un seul exercice est publié",
      () => {
        stored().contents[3] = "published"
      },
    ],
  ])("une leçon %s est refusée dès la validation, avant tout plan", async (_, change) => {
    await run([lesson()])
    expect((await validate(lesson())).errors).toEqual([])
    change()
    const { errors, plan } = await validate(lesson())

    expect([reported(errors), plan]).toEqual([PUBLISHED, null])
  })

  it("une leçon publiée entre la validation et l'écriture se lit « déjà publiée », pas « échec d'écriture »", async () => {
    await run([lesson()])
    library.beforeReplace = () => library.publish()
    const before = stored().node
    const { counts, errors } = await run([lesson({ subtitle: "Nouveau" })])

    expect([counts, reported(errors)]).toEqual([[0, 0, 1], PUBLISHED])
    expect(first(errors).params).toEqual({ course: "Racines carrées" })
    expect(stored().node).toBe(before)
  })

  it("CA-05 : une leçon publiée, refusée à l'import, se réimporte une fois supprimée", async () => {
    await run([lesson()])
    library.publish()
    expect((await run([lesson()])).counts).toEqual([0, 0, 1])
    library.lessons.pop()

    expect((await run([lesson()])).counts).toEqual([1, 0, 0])
    expect(stored().status).toBe("draft")
  })

  // Une écriture que la base refuse dit la classe de l'exception et la contrainte en cause, sans aucune donnée.
  it("un refus de la base est noté write_failed avec l'exception et la contrainte", async () => {
    const refusal = failure("conflict", {
      base: ["write_failed"],
      exception: ["ActiveRecord::RecordNotUnique"],
      constraint: ["index_courses_on_slug"],
    })
    const transaction = stub<TransactionPort>({ attempt: async () => refusal, attemptWithCause: async () => refusal })
    const { errors } = await run([lesson()], { transaction })

    expect(reported(errors)).toEqual([[ROOT, "write_failed"]])
    expect(first(errors).params).toEqual({ exception: "ActiveRecord::RecordNotUnique", constraint: "index_courses_on_slug" })
  })

  it("replace: exercises — une leçon publiée garde son cours et ses fiches, et reçoit les exercices du fichier", async () => {
    await run([lesson()])
    library.publish()
    const slugs = stored().node.notions.map(({ slug }) => slug)
    const file = lesson({ subtitle: "Changé", theme: "teal", exercises: [1, 2, 3, 4].map((rank) => exercise(`Nouveau ${rank}`)) })
    const { counts, details } = await run([file, lesson({ name: "Autre leçon" })], { replace: "exercises" })

    expect(counts).toEqual([2, 0, 0])
    expect(details).toEqual({ essentials_created: 2, exercises_created: 12, questions_created: 60, answers_created: 120 })
    const { status, node } = stored()
    expect([status, node.subtitle, node.sheetTheme]).toEqual(["published", "Calculer et simplifier", "blue"])
    expect(node.notions.map(({ slug }) => slug)).toEqual(slugs)
    expect(node.exercises.map(({ title }) => title)).toEqual(["Nouveau 1", "Nouveau 2", "Nouveau 3", "Nouveau 4"])
    expect(at(library.lessons, 1).node.name, "une leçon absente est créée entière").toBe("Autre leçon")
  })

  it("replace: exercises — une notion absente de la leçon la refuse avec son nom, et rien n'est remplacé", async () => {
    await run([lesson()])
    const before = stored().node
    const file = lesson({ notions: [notion("Simplifier une racine carrée", "triangle-thales"), notion("  Une   notion nouvelle ")] })
    const { counts, errors } = await run([file], { replace: "exercises" })

    expect([counts, reported(errors)]).toEqual([[0, 0, 1], [["courses[0].notions[1].name", "notion_not_found"]]])
    expect(first(errors).params).toEqual({ name: "Une notion nouvelle" })
    expect(stored().node).toBe(before)
  })

  it("replace: lesson (ADR-0123) — une leçon publiée est réécrite entière, en brouillon ; une absente est créée", async () => {
    await run([lesson()], { replace: "lesson" })
    library.publish()
    const file = lesson({ subtitle: "Changé", theme: "teal", notions: [notion("Une notion nouvelle")] })
    const { counts } = await run([file], { replace: "lesson" })

    expect(counts).toEqual([1, 0, 0])
    const { status, slug, node } = stored()
    expect([library.lessons.length, status, slug, node.subtitle, node.sheetTheme]).toEqual([
      1,
      "draft",
      "racines-carrees",
      "Changé",
      "teal",
    ])
    expect(node.notions.map(({ name }) => name)).toEqual(["Une notion nouvelle"])
  })

  it("replace: create_only — une leçon présente reste intacte et compte ignorée ; une absente est créée", async () => {
    await run([lesson()])
    library.publish()
    const before = stored().node
    const { counts } = await run([lesson({ subtitle: "Changé" }), lesson({ name: "Cubes" })], { replace: "create_only" })

    expect(counts).toEqual([1, 1, 0])
    expect([stored().node, stored().status]).toEqual([before, "published"])
    expect(library.lessons.map(({ node }) => node.name)).toEqual(["Racines carrées", "Cubes"])
  })

  it("l'écrivain reçoit l'auteur et l'heure du lot", async () => {
    const received: unknown[] = []
    const importer = new ImportCourseTree({
      courses: library.courses,
      essentials: library.essentials,
      taxonomy: taxonomyPort(),
      writer: {
        ...library.writer,
        write: async (input) => {
          received.push([input.authorId, input.at, input.courses?.length])
          return library.writer.write(input)
        },
      },
    })
    const written = await importer.write({ items: [await validate(lesson())], authorId: 9, at: NOW })

    expect([written.imported, received]).toEqual([1, [[9, NOW, 1]]])
  })
})
