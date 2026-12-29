import { createHash } from "node:crypto"
import { describe, expect, it, test } from "vitest"
import type { ExerciseRepositoryPort } from "../../../src/assessment/ports/exercise-repository-port.ts"
import type { Course } from "../../../src/catalog/entities/course.ts"
import { ImportError } from "../../../src/catalog/entities/import-error.ts"
import type { ImportReport } from "../../../src/catalog/entities/import-report.ts"
import type { Level } from "../../../src/catalog/entities/level.ts"
import type { Material } from "../../../src/catalog/entities/material.ts"
import { parameterize } from "../../../src/catalog/entities/ruby-text.ts"
import type { Series } from "../../../src/catalog/entities/series.ts"
import type { TaxonomyLookup } from "../../../src/catalog/entities/taxonomy-lookup.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import { type CourseRepositoryPort, courseKey } from "../../../src/catalog/ports/course-repository-port.ts"
import type { EssentialRepositoryPort } from "../../../src/catalog/ports/essential-repository-port.ts"
import type { ImportReportRepositoryPort } from "../../../src/catalog/ports/import-report-repository-port.ts"
import type { LessonFile } from "../../../src/catalog/ports/lesson-source-port.ts"
import type { ReferentialCompletion } from "../../../src/catalog/ports/referential-completer-port.ts"
import type { TaxonomyRepositoryPort } from "../../../src/catalog/ports/taxonomy-repository-port.ts"
import { LoadRepositoryLessons, LoadSummary } from "../../../src/catalog/use-cases/load-repository-lessons.ts"
import type { UserRepositoryPort } from "../../../src/identity/ports/user-repository-port.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import type { ContentStatus } from "../../../src/shared/content-status.ts"
import { failure, type Result, success } from "../../../src/shared/result.ts"
import { stub, team } from "../../school/fakes.ts"
import { codeOf, first, importReport, okValue } from "../fakes.ts"

const NOW = new Date("2026-10-31T08:00:00Z")
const ACTOR = team()
const KIND = "course_tree"
const PREFIX = "chargement-automatique-"
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")

const lessonFile = (course: Record<string, string>, importName: string, levelDirectory: string, subjects: boolean): LessonFile => {
  const content = JSON.stringify({ courses: [course] })
  return { importName: `${PREFIX}${importName}.json`, checksumSha256: sha256(content), content, levelDirectory, subjects }
}
/** Une leçon à sujets de devoir. */
const THALES = lessonFile({ name: " Thalès ", level_name: "3ème", material_name: "Maths" }, "3eme-maths-thales", "3eme", true)
/** Une leçon v3 du programme, sans sujet par défaut. */
const programme = (name: string, { folder = "tle-c", subjects = false } = {}): LessonFile =>
  lessonFile({ name, level_name: "Tle", material_name: "Maths" }, `${folder}-maths-${parameterize(name)}`, folder, subjects)
/** Le nom d'import d'un chargement entier (Develop), distinct de celui d'un chargement « exercices et sujets ». */
const whole = ({ importName }: LessonFile) => importName.replace(PREFIX, `${PREFIX}entiere-`)

const lookupOf = (level: number | null, material: number | null) =>
  stub<TaxonomyLookup>({
    resolveLevel: () => (level === null ? null : stub<Level>({ id: level })),
    resolveMaterial: () => (material === null ? null : stub<Material>({ id: material })),
    resolveSeries: (name) => (name ? stub<Series>({ id: 9 }) : null),
  })

/** Un double qui lève. */
const fails =
  (message: string, build: (message: string) => Error = (text) => new Error(text)) =>
  async (): Promise<never> => {
    throw build(message)
  }

type Run = (input: { reportId: number }) => Promise<Result<ImportReport | null>>
type Options = {
  lessons: readonly LessonFile[]
  /** Empreinte du dernier chargement, par nom d'import. */
  loaded: Record<string, string>
  reports: Partial<ImportReportRepositoryPort>
  orphans: readonly string[]
  author: typeof ACTOR | null
  forbidden: boolean
  courseStatus: ContentStatus
  draftExercises: readonly string[]
  draftEssentials: readonly string[]
  lookup: TaxonomyLookup
  start: Result<unknown> | (() => Promise<never>)
  /** Ce que rend chacune des trois étapes d'import, sinon un rapport sans erreur. */
  runs: Partial<Record<"run" | "run_lesson" | "run_create", Result<ImportReport | null> | (() => Promise<never>)>>
  /** La leçon que l'import écrit : clé de doublon, puis slug. */
  writes: readonly [name: string, slug: string]
  cascade: Result<{ exercises: number; skipped: number }> | (() => Promise<never>)
  referential: Partial<ReferentialCompletion> | (() => Promise<never>)
  /** Ce que la garde répond ; absente par défaut, comme au chargement général. */
  guard: { mayRepublish?: boolean; mayReplace?: boolean }
}

/** Le use case sur des doubles ; calls, logs et rejections disent ce qu'il a fait. */
function setUp(options: Partial<Options> = {}) {
  const { lessons = [THALES], loaded = {}, orphans = [], author = ACTOR, courseStatus = "published", runs = {}, writes } = options
  const { start = success(null), cascade = success({ exercises: 3, skipped: 0 }), referential = {} } = options
  const calls: unknown[][] = []
  const logs: [string, string][] = []
  const rejections: Parameters<ImportReportRepositoryPort["recordRejection"]>[0][] = []
  const failedRunning: unknown[] = []
  const asked: [question: string, slug: string][] = []
  const completed = { calls: 0 }
  const keyOf = (name: string, seriesId: number | null = null) => courseKey(name, { levelId: 1, materialId: 2, seriesId })
  const slugs = new Map([
    [keyOf("Thalès"), "thales"],
    [keyOf("Thalès", 9), "thales-serie"],
    [keyOf("Pythagore"), "pythagore"],
  ])
  const run = (step: "run" | "run_lesson" | "run_create") => {
    const call: Run = async ({ reportId }) => {
      calls.push([step, reportId])
      if (writes) slugs.set(keyOf(writes[0]), writes[1])
      const programmed = runs[step] ?? success(importReport({ status: "completed", importedCount: 1 }))
      return typeof programmed === "function" ? programmed() : programmed
    }
    return { call }
  }

  const useCase = new LoadRepositoryLessons({
    source: { lessons: async () => lessons },
    reports: stub<ImportReportRepositoryPort>({
      lastLoadedChecksum: async ({ kind, fileName }) => (kind === KIND ? (loaded[fileName] ?? null) : null),
      failRunningNamed: async (input) => {
        failedRunning.push(input)
        return orphans
      },
      recordRejection: async (line) => {
        rejections.push(line)
        return importReport()
      },
      ...options.reports,
    }),
    users: stub<UserRepositoryPort>({ oldestActiveTeamActor: async () => author }),
    courses: stub<CourseRepositoryPort>({
      findBySlug: async ({ slug }) => stub<Course>({ id: 5, slug, status: courseStatus }),
      slugsByKey: async () => new Map(slugs),
    }),
    essentials: stub<EssentialRepositoryPort>({ draftSlugs: async () => options.draftEssentials ?? [] }),
    exercises: stub<ExerciseRepositoryPort>({ draftPublicIds: async () => [...(options.draftExercises ?? [])] }),
    taxonomy: stub<TaxonomyRepositoryPort>({ lookup: async () => options.lookup ?? lookupOf(1, 2) }),
    startImport: {
      call: async ({ actor, dto }) => {
        if (typeof start === "function") return start()
        calls.push(["start", actor, dto.files.map((file) => [file.filename, Buffer.from(file.content).toString()]), dto.kind])
        return start.ok ? success(importReport({ id: 42 })) : start
      },
    },
    runImport: run("run"),
    runLessonImport: run("run_lesson"),
    runCreateImport: run("run_create"),
    publishCascade: {
      call: async ({ actor, root, slug }) => {
        if (typeof cascade === "function") return cascade()
        calls.push(["cascade", actor, root, slug])
        return cascade.ok ? success({ root: null, essentials: 0, skippedImages: 0, ...cascade.value }) : cascade
      },
    },
    policy: options.forbidden ? { call: () => failure("forbidden") } : new ManageContentPolicy(),
    logger: {
      info: (message) => logs.push(["info", message]),
      warn: (message) => logs.push(["warn", message]),
      error: (message) => logs.push(["error", message]),
    },
    clock: fixedClock(NOW),
    referential: {
      complete: async () => {
        completed.calls += 1
        if (typeof referential === "function") return referential()
        const nothing = { levels: [], series: [], pairs: [], materials: [], planEntries: [], drenas: [], conflicts: [], interruptions: [] }
        return { ...nothing, ...referential }
      },
    },
    ...(options.guard && {
      guard: {
        mayRepublish: async (slug) => {
          asked.push(["mayRepublish", slug])
          return options.guard?.mayRepublish ?? true
        },
        mayReplace: async (slug) => {
          asked.push(["mayReplace", slug])
          return options.guard?.mayReplace ?? true
        },
      },
    }),
  })
  const load = (environmentName: string | null = "Staging", prEnvironment = false) => useCase.call({ environmentName, prEnvironment })
  return {
    calls,
    asked,
    logs,
    rejections,
    failedRunning,
    completed,
    load,
    steps: () => calls.map(([step]) => step),
    /** Le statut de chaque leçon. */
    statuses: async (environmentName = "Staging") => okValue(await load(environmentName)).lessons,
  }
}

/** L'envoi d'un fichier, tel que StartImport le reçoit. */
const started = (lesson: LessonFile, fileName = lesson.importName) => ["start", ACTOR, [[fileName, lesson.content]], KIND]
const published = (slug: string) => ["cascade", ACTOR, "course", slug]
const refusedReport = (errorCount: number, importErrors: readonly ImportError[] = []) =>
  success(importReport({ status: "completed", errorCount, importErrors: [...importErrors], importedCount: 1 }))

// Staging sert aux cas communs (empreinte, refus, publication, journal), sur une leçon à sujets chargée en mode exercises.
describe("LoadRepositoryLessons : mécanique commune", () => {
  test("une leçon à sujets changée : un envoi sous le nom d'import, l'import des exercices, puis la cascade", async () => {
    const { load, calls } = setUp()

    expect(okValue(await load())).toEqual(new LoadSummary({ outcome: "done", lessons: { [THALES.importName]: "loaded" } }))
    expect(calls).toEqual([started(THALES), ["run", 42], published("thales")])
  })

  test("une leçon de série est retrouvée par sa clé, série comprise", async () => {
    const course = { name: "Thalès", level_name: "3ème", material_name: "Maths", series_name: "D" }
    const lesson = lessonFile(course, "tle-maths-thales", "tle", true)
    const { statuses, calls } = setUp({ lessons: [lesson] })

    expect(await statuses()).toEqual({ [lesson.importName]: "loaded" })
    expect(calls.at(-1)).toEqual(published("thales-serie"))
  })

  test("nom d'environnement sans égard à la casse", async () => {
    expect(await setUp().statuses("STAGING")).toEqual({ [THALES.importName]: "loaded" })
  })

  it.each([
    ["production", false],
    ["Develop", true],
    [null, false],
  ])("environnement %j (PR : %j) : rien du tout", async (name, pr) => {
    const { load, calls, rejections } = setUp()

    expect(okValue(await load(name, pr))).toEqual(new LoadSummary({ outcome: "skipped" }))
    expect([calls, rejections]).toEqual([[], []])
  })

  it.each(["Develop", "Recette"])("%s sans membre d'équipe actif : rien n'est chargé ni écrit", async (name) => {
    const { load, calls, rejections } = setUp({ author: null })

    expect(okValue(await load(name)).outcome).toBe("no_author")
    expect([calls, rejections]).toEqual([[], []])
  })

  test("nom inconnu : rien n'est chargé, une ligne refusée nomme l'environnement, au nom du plus ancien de l'équipe", async () => {
    const { load, calls, rejections } = setUp()

    expect(okValue(await load(" Recette "))).toEqual(new LoadSummary({ outcome: "unknown_environment" }))
    expect(calls).toEqual([])
    expect(rejections).toEqual([
      {
        ...{ kind: KIND, importedById: 7, at: NOW, checksumSha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
        errors: [new ImportError({ path: "$", code: "unknown_environment", params: { name: "Recette" } })],
      },
    ])
  })

  test("un auteur sans droit sur les contenus ne charge rien et ne laisse aucune ligne", async () => {
    const { load, calls, rejections } = setUp({ forbidden: true })

    expect(codeOf(await load("Recette"))).toBe("forbidden")
    expect([calls, rejections]).toEqual([[], []])
  })

  const UNCHANGED = { loaded: { [THALES.importName]: THALES.checksumSha256 } }

  test("fichier inchangé et leçon toute publiée : rien, pas même une ligne de journal", async () => {
    const { statuses, calls, logs } = setUp(UNCHANGED)

    expect(await statuses()).toEqual({ [THALES.importName]: "unchanged" })
    expect([calls, logs]).toEqual([[], []])
  })

  it.each<[string, Partial<Options>]>([
    ["un exercice brouillon", { draftExercises: ["abc"] }],
    ["une notion brouillon", { draftEssentials: ["fiche"] }],
    ["une leçon non publiée", { courseStatus: "draft" }],
  ])("fichier inchangé avec %s : publication reprise, sans réimport", async (_, state) => {
    const { statuses, calls, logs } = setUp({ ...UNCHANGED, ...state })

    expect(await statuses()).toEqual({ [THALES.importName]: "republished" })
    expect(calls).toEqual([published("thales")])
    expect(logs).toEqual([["info", "[contenus] Thalès : publiée, 3 exercice(s) publié(s)"]])
  })

  it.each<[string, Options["cascade"], string]>([
    ["refus", failure("conflict"), "publication refusée (conflict)"],
    ["exception", fails("boom"), "publication interrompue (Error : boom)"],
  ])("republication en échec (%s) : journalisée avec le nom de la leçon, rien n'est levé", async (_, cascade, line) => {
    const { statuses, logs } = setUp({ ...UNCHANGED, courseStatus: "draft", cascade })

    expect(await statuses()).toEqual({ [THALES.importName]: "unpublished" })
    expect(logs).toEqual([["error", `[contenus] Thalès : ${line}`]])
  })

  test("une empreinte différente de la dernière chargée : rechargée", async () => {
    expect(await setUp({ loaded: { [THALES.importName]: "autre" } }).statuses()).toEqual({ [THALES.importName]: "loaded" })
  })

  it.each([
    ["invalid", { files: ["blank"] }],
    ["conflict", { kind: ["already_running"] }],
  ] as const)("import qui ne démarre pas (%s) : signalé avec le nom de la leçon, rien ne tourne", async (code, errors) => {
    const { statuses, steps, logs } = setUp({ start: failure(code, errors) })

    expect(await statuses()).toEqual({ [THALES.importName]: "not_started" })
    expect(steps()).toEqual(["start"])
    expect(logs).toEqual([["error", `[contenus] Thalès : import non démarré (${code} ${JSON.stringify(errors)})`]])
  })

  it.each<[string, Result<ImportReport | null>, string, string]>([
    ["des erreurs", refusedReport(1), "warn", "import refusé (completed, 1 erreur(s)), voir Imports"],
    ["rejeté", success(importReport({ status: "rejected" })), "warn", "import refusé (rejected, 0 erreur(s)), voir Imports"],
    ["interdit", failure("forbidden"), "error", "import en échec (forbidden)"],
  ])("leçon refusée par l'import (%s) : pas publiée, journalisée", async (_, run, level, line) => {
    const { statuses, steps, logs } = setUp({ runs: { run } })

    expect(await statuses()).toEqual({ [THALES.importName]: "refused" })
    expect(steps()).toEqual(["start", "run"])
    expect(logs).toEqual([[level, `[contenus] Thalès : ${line}`]])
  })

  it.each<[string, Partial<Options>]>([
    ["après l'import", {}],
    ["en reprise", { ...UNCHANGED, courseStatus: "draft" }],
  ])("cascade qui laisse des brouillons, %s : avertissement avec leur nombre, publiée en partie", async (_, state) => {
    const { statuses, logs } = setUp({ ...state, cascade: success({ exercises: 3, skipped: 2 }) })

    expect(await statuses()).toEqual({ [THALES.importName]: "partially_published" })
    expect(logs).toEqual([["warn", "[contenus] Thalès : 2 exercice(s) laissé(s) en brouillon (non publiables), 3 publié(s)"]])
  })

  test("cascade refusée après l'import : chargée mais non publiée", async () => {
    const { statuses, logs } = setUp({ cascade: failure("conflict") })

    expect(await statuses()).toEqual({ [THALES.importName]: "unpublished" })
    expect(logs).toEqual([["error", "[contenus] Thalès : publication refusée (conflict)"]])
  })

  test("exception sur une leçon : journalisée avec son nom et sa classe, les suivantes sont tentées", async () => {
    const second = lessonFile({ name: "Pythagore", level_name: "3ème", material_name: "Maths" }, "3eme-maths-pythagore", "3eme", true)
    const lastLoadedChecksum: ImportReportRepositoryPort["lastLoadedChecksum"] = async ({ fileName }) =>
      fileName.includes("thales") ? fails("base coupée")() : null
    const { statuses, logs } = setUp({ lessons: [THALES, second], reports: { lastLoadedChecksum } })

    expect(await statuses()).toEqual({ [THALES.importName]: "failed", [second.importName]: "loaded" })
    expect(first(logs)).toEqual(["error", "[contenus] Thalès : échec (Error : base coupée)"])
  })

  // La source écarte déjà ces fichiers ; s'il en passait un, il n'arrêterait pas les autres.
  test.each(['{"courses":[]}', '{"courses":[5]}', '{"courses":{"name":"Thalès"}}', "{}", "[]", "{"])(
    "fichier sans leçon (%s) : journalisé sous le nom du fichier, la leçon suivante est chargée",
    async (content) => {
      const broken = { ...THALES, importName: `${PREFIX}vide.json`, content, checksumSha256: sha256(content) }
      const { statuses, logs } = setUp({ lessons: [broken, THALES] })

      expect(await statuses("Develop")).toEqual({ [broken.importName]: "failed", [THALES.importName]: "replaced" })
      const cause = content === "{" ? "SyntaxError : " : "Error : fichier sans leçon"
      expect(first(logs)).toEqual(["error", expect.stringContaining(`[contenus] ${broken.importName} : échec (${cause}`)])
    },
  )

  it.each<[string, Partial<Options>, string]>([
    ["l'envoi", { start: fails("plus de place", (text) => new RangeError(text)) }, "RangeError : plus de place"],
    ["l'import", { runs: { run: fails("tâche tuée") } }, "Error : tâche tuée"],
  ])("exception pendant %s : failed, classe et message au journal", async (_, options, cause) => {
    const { statuses, logs } = setUp(options)

    expect(await statuses()).toEqual({ [THALES.importName]: "failed" })
    expect(logs).toEqual([["error", `[contenus] Thalès : échec (${cause})`]])
  })

  test("le bilan compte chaque statut : la somme égale le nombre de fichiers", () => {
    const { STATUSES } = LoadRepositoryLessons
    const lessons = Object.fromEntries([...STATUSES.map((status, index) => [`f${index}`, status] as const), ["g", "ignored"] as const])
    const { counts } = new LoadSummary({ outcome: "done", lessons })

    expect(counts).toEqual(Object.fromEntries(STATUSES.map((status) => [status, status === "ignored" ? 2 : 1])))
    expect(Object.values(counts).reduce((sum, count) => sum + count)).toBe(Object.keys(lessons).length)
    expect(new LoadSummary({ outcome: "skipped" }).counts).toEqual(Object.fromEntries(STATUSES.map((status) => [status, 0])))
  })
})

// ADR-0123, amendé le 2026-11-04 : Develop remplace entier chaque fichier v3, sans manifeste.
describe("LoadRepositoryLessons : Develop remplace entière", () => {
  it.each([
    ["sans sujets", programme("Pythagore"), "pythagore", "Pythagore"],
    ["à sujets, sujets compris", THALES, "thales", "Thalès"],
  ])("leçon présente %s : import entier puis publication", async (_, lesson, slug, name) => {
    const { statuses, calls, logs } = setUp({ lessons: [lesson] })

    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "replaced" })
    expect(calls).toEqual([started(lesson, whole(lesson)), ["run_lesson", 42], published(slug)])
    expect(logs).toContainEqual(["info", `[contenus] ${name} : leçon remplacée entière (${whole(lesson)})`])
  })

  test("leçon absente : créée entière", async () => {
    const lesson = programme("Suites numériques", { folder: "1ere-d" })
    const { statuses, steps, calls, logs } = setUp({ lessons: [lesson], writes: ["Suites numériques", "suites-numeriques"] })

    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "created" })
    expect(steps()).toEqual(["start", "run_lesson", "cascade"])
    expect(calls.at(-1)).toEqual(published("suites-numeriques"))
    expect(first(logs)).toEqual(["info", `[contenus] Suites numériques : leçon créée (${whole(lesson)})`])
  })

  test("une 3ème sans sujets est remplacée, une absente de n'importe quel dossier est créée", async () => {
    const third = programme("Pythagore", { folder: "3eme" })
    const stray = programme("Calcul littéral", { folder: "dossier-hors-programme" })
    const { statuses, steps } = setUp({ lessons: [stray, third], writes: ["Calcul littéral", "calcul-litteral"] })

    expect(await statuses("Develop")).toEqual({ [stray.importName]: "created", [third.importName]: "replaced" })
    expect(steps()).toEqual(["start", "run_lesson", "cascade", "start", "run_lesson", "cascade"])
  })

  test("chaque fichier v3 donné est chargé, tout dossier, avec ou sans sujets, par le seul import entier", async () => {
    const lessons = [
      programme("Pythagore"),
      programme("Thalès", { folder: "tle-d", subjects: true }),
      programme("Pythagore", { folder: "3eme" }),
      programme("Thalès", { folder: "6eme" }),
      THALES,
    ]
    const { statuses, steps, logs } = setUp({ lessons })

    expect(await statuses("Develop")).toEqual(Object.fromEntries(lessons.map(({ importName }) => [importName, "replaced"])))
    expect(steps()).toEqual(lessons.flatMap(() => ["start", "run_lesson", "cascade"]))
    expect(logs.filter(([, line]) => line.includes("non chargé(s) ici"))).toEqual([])
  })

  test("ne supprime jamais : une source vide n'écrit rien, un seul fichier n'importe que sa leçon", async () => {
    const empty = setUp({ lessons: [] })
    expect(okValue(await empty.load("Develop"))).toEqual(new LoadSummary({ outcome: "done" }))
    expect(empty.calls).toEqual([])

    // Thalès est présente aussi ; seul le fichier Pythagore est donné.
    const lesson = programme("Pythagore")
    const { statuses, calls } = setUp({ lessons: [lesson] })
    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "replaced" })
    expect(calls).toEqual([started(lesson, whole(lesson)), ["run_lesson", 42], published("pythagore")])
  })

  test("un fichier déjà chargé entier et inchangé, même à sujets : unchanged", async () => {
    const { statuses, calls } = setUp({ loaded: { [whole(THALES)]: THALES.checksumSha256 } })

    expect(await statuses("Develop")).toEqual({ [THALES.importName]: "unchanged" })
    expect(calls).toEqual([])
  })

  // Avant l'amendement, Develop chargeait Thalès en « exercices et sujets » : cette empreinte ne dit pas la leçon entière.
  test("un fichier inchangé mais chargé seulement en exercices est remplacé entier ; Staging, lui, n'y touche pas", async () => {
    const loaded = { [THALES.importName]: THALES.checksumSha256 }
    const develop = setUp({ loaded })
    const staging = setUp({ loaded })

    expect(await develop.statuses("Develop")).toEqual({ [THALES.importName]: "replaced" })
    expect(develop.steps()).toEqual(["start", "run_lesson", "cascade"])
    expect(await staging.statuses("Staging")).toEqual({ [THALES.importName]: "unchanged" })
    expect(staging.calls).toEqual([])
  })

  test("leçon du programme inchangée : rien ; publication interrompue : reprise sans réimport", async () => {
    const lesson = programme("Pythagore")
    const same = { lessons: [lesson], loaded: { [whole(lesson)]: lesson.checksumSha256 } }
    const interrupted = setUp({ ...same, courseStatus: "draft" })

    expect(await setUp(same).statuses("Develop")).toEqual({ [lesson.importName]: "unchanged" })
    expect(await interrupted.statuses("Develop")).toEqual({ [lesson.importName]: "republished" })
    expect(interrupted.calls).toEqual([published("pythagore")])
  })

  test("import entier refusé : pas publié, statut et nombre d'erreurs au journal", async () => {
    const lesson = programme("Pythagore")
    const { statuses, steps, logs } = setUp({ lessons: [lesson], runs: { run_lesson: refusedReport(2) } })

    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "refused" })
    expect(steps()).toEqual(["start", "run_lesson"])
    expect(logs).toEqual([["warn", "[contenus] Pythagore : import refusé (completed, 2 erreur(s)), voir Imports"]])
  })

  test("import refusé : code, chemin et paramètres sûrs des trois premières erreurs, rien d'autre", async () => {
    const error = (path: string, code: string, params: Record<string, unknown>) => new ImportError({ path, code, params })
    const errors = [
      error("courses[0].level_name", "unknown_level", { value: "Tle" }),
      error("courses[0]", "write_failed", { exception: "ActiveRecord::InvalidForeignKey", constraint: "fk_rails_1" }),
      error("courses[0].notions[0].name", "invalid_value", { value: "Nom de notion" }),
      error("courses[0].notions[1]", "schema", { keyword: "required" }),
    ]
    const { load, logs } = setUp({ lessons: [programme("Pythagore")], runs: { run_lesson: refusedReport(4, errors) } })
    await load("Develop")

    const reasons = [
      "unknown_level courses[0].level_name (value: Tle)",
      "write_failed courses[0] (exception: ActiveRecord::InvalidForeignKey, constraint: fk_rails_1)",
      "invalid_value courses[0].notions[0].name",
    ]
    expect(logs).toEqual([["warn", `[contenus] Pythagore : import refusé (completed, 4 erreur(s)), voir Imports : ${reasons.join(" ; ")}`]])
  })

  test("une erreur illisible laisse le refus journalisé comme refus, sans motif", async () => {
    const broken = Object.defineProperty({}, "params", {
      get() {
        throw new Error("illisible")
      },
    }) as ImportError
    const lesson = programme("Pythagore")
    const { statuses, logs } = setUp({ lessons: [lesson], runs: { run_lesson: refusedReport(1, [broken]) } })

    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "refused" })
    expect(logs).toEqual([["warn", "[contenus] Pythagore : import refusé (completed, 1 erreur(s)), voir Imports"]])
  })

  test("remplacée entière se dit au journal avant la publication", async () => {
    const lesson = programme("Pythagore")
    const { load, logs } = setUp({ lessons: [lesson], cascade: failure("conflict") })
    await load("Develop")

    expect(logs).toEqual([
      ["info", `[contenus] Pythagore : leçon remplacée entière (${whole(lesson)})`],
      ["error", "[contenus] Pythagore : publication refusée (conflict)"],
    ])
  })

  it.each([
    ["niveau", lookupOf(null, 2)],
    ["matière", lookupOf(1, null)],
  ])("%s inconnu ici : la leçon n'est pas prise pour présente, l'import dit pourquoi", async (_, lookup) => {
    const lesson = programme("Pythagore")
    const { statuses, steps } = setUp({ lessons: [lesson], lookup, runs: { run_lesson: refusedReport(1) } })

    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "refused" })
    expect(steps()).toEqual(["start", "run_lesson"])
  })
})

describe("LoadRepositoryLessons : une garde protège ce qu'une personne a décidé à l'écran", () => {
  const lesson = programme("Pythagore")
  const unchanged = { lessons: [lesson], loaded: { [whole(lesson)]: lesson.checksumSha256 } }

  it.each([
    ["archivée", { courseStatus: "archived" }],
    ["avec un exercice en brouillon", { draftExercises: ["a"] }],
  ] as const)("fichier inchangé, leçon %s : laissée ainsi quand la garde refuse, republiée quand elle accepte", async (_, state) => {
    const refused = setUp({ ...unchanged, ...state, guard: { mayRepublish: false } })
    expect(await refused.statuses("Develop")).toEqual({ [lesson.importName]: "unchanged" })
    expect(refused.calls).toEqual([])
    expect(refused.asked).toEqual([["mayRepublish", "pythagore"]])

    const accepted = setUp({ ...unchanged, ...state, guard: { mayRepublish: true } })
    expect(await accepted.statuses("Develop")).toEqual({ [lesson.importName]: "republished" })
  })

  test("leçon présente que la garde refuse de remplacer : rien n'est importé, le journal la nomme", async () => {
    const { statuses, calls, logs, asked } = setUp({ lessons: [lesson], guard: { mayReplace: false } })

    expect(await statuses("Develop")).toEqual({ [lesson.importName]: "ignored" })
    expect(calls).toEqual([])
    expect(asked).toEqual([["mayReplace", "pythagore"]])
    expect(logs).toEqual([["info", "[contenus] Pythagore : leçon écrite à l'écran, laissée en place (pythagore)"]])
  })

  test("la garde accepte : remplacée ; leçon absente : créée sans rien lui demander", async () => {
    expect(await setUp({ lessons: [lesson], guard: { mayReplace: true } }).statuses("Develop")).toEqual({ [lesson.importName]: "replaced" })

    const absent = programme("Suites numériques")
    const { statuses, asked } = setUp({
      lessons: [absent],
      writes: ["Suites numériques", "suites-numeriques"],
      guard: { mayReplace: false },
    })
    expect(await statuses("Develop")).toEqual({ [absent.importName]: "created" })
    expect(asked).toEqual([])
  })
})

describe("LoadRepositoryLessons : Staging crée seulement", () => {
  test("leçon du programme absente : créée par l'import de création, puis publiée", async () => {
    const lesson = programme("Suites numériques", { folder: "1ere-d" })
    const { statuses, calls } = setUp({ lessons: [lesson], writes: ["Suites numériques", "suites-numeriques"] })

    expect(await statuses()).toEqual({ [lesson.importName]: "created" })
    expect(calls).toEqual([started(lesson), ["run_create", 42], published("suites-numeriques")])
  })

  it.each<[string, (lesson: LessonFile) => Partial<Options>]>([
    ["jamais chargée", () => ({})],
    ["déjà chargée, en brouillon", (lesson) => ({ loaded: { [lesson.importName]: lesson.checksumSha256 }, courseStatus: "draft" })],
  ])("leçon du programme présente (%s) : intacte, ignored", async (_, state) => {
    const lesson = programme("Pythagore")
    const { statuses, calls } = setUp({ lessons: [lesson], ...state(lesson) })

    expect(await statuses()).toEqual({ [lesson.importName]: "ignored" })
    expect(calls).toEqual([])
  })

  test("leçon du programme à sujets : seuls ses exercices sont rechargés", async () => {
    const lesson = programme("Thalès", { subjects: true })
    const { statuses, steps } = setUp({ lessons: [lesson] })

    expect(await statuses()).toEqual({ [lesson.importName]: "loaded" })
    expect(steps()).toEqual(["start", "run", "cascade"])
  })

  test("leçon hors des dossiers du programme : pas chargée", async () => {
    const { statuses, calls } = setUp({ lessons: [programme("Pythagore", { folder: "3eme" })] })

    expect(await statuses()).toEqual({})
    expect(calls).toEqual([])
  })

  test("leçon apparue entre-temps, sautée comme doublon : ignored, pas created", async () => {
    const lesson = programme("Suites numériques", { folder: "1ere-d" })
    const skipped = success(importReport({ status: "completed", importedCount: 0 }))
    const { statuses, steps } = setUp({ lessons: [lesson], runs: { run_create: skipped } })

    expect(await statuses()).toEqual({ [lesson.importName]: "ignored" })
    expect(steps()).toEqual(["start", "run_create"])
  })

  test("les fichiers non chargés ici sont comptés en une ligne, par dossier de niveau", async () => {
    const { load, logs } = setUp({
      lessons: [programme("Suites", { folder: "tle-e" }), programme("Pythagore", { folder: "3eme" }), THALES],
    })
    await load()

    expect(first(logs)).toEqual(["info", "[contenus] fichier(s) v3 non chargé(s) ici : 3eme 1, tle-e 1"])
  })
})

// ADR-0123 §8 et §9.
describe("LoadRepositoryLessons : avant le chargement", () => {
  test("Develop complète le référentiel et journalise ce qu'il a créé", async () => {
    const { load, logs, completed } = setUp({
      referential: {
        levels: ["1ère"],
        series: ["A1", "A2"],
        pairs: ["1ère A1", "1ère A2"],
        materials: ["EDHC"],
        planEntries: [1, 2, 3],
        drenas: ["Abidjan 1", "Aboisso"],
        conflicts: ["matière Mathématiques"],
        interruptions: ["barème (Error : coupé)"],
      },
    })
    await load("Develop")

    const created = "niveaux 1ère ; séries A1, A2 ; couples 1ère A1, 1ère A2 ; matières EDHC ; barème 3 entrée(s) ; DRENA 2"
    expect(completed.calls).toBe(1)
    expect(logs.slice(0, 3)).toEqual([
      ["info", `[contenus] référentiel complété : ${created}`],
      ["warn", "[contenus] référentiel : non créé (déjà pris) : matière Mathématiques"],
      ["error", "[contenus] référentiel interrompu : barème (Error : coupé)"],
    ])
  })

  test("un référentiel complet ne journalise rien", async () => {
    const { load, logs } = setUp()
    await load("Develop")

    expect(logs.filter(([, line]) => line.includes("référentiel"))).toEqual([])
  })

  test("Staging, vidé, complète aussi le référentiel", async () => {
    const { load, logs, completed } = setUp({ referential: { levels: ["Tle"], series: ["D"], pairs: ["Tle D"], materials: ["SVT"] } })
    await load()

    expect(completed.calls).toBe(1)
    expect(first(logs)).toEqual(["info", "[contenus] référentiel complété : niveaux Tle ; séries D ; couples Tle D ; matières SVT"])
  })

  it.each([
    ["production", false],
    ["Develop", true],
    ["Staging", true],
    ["Recette", false],
  ])("%s (PR : %j) ne touche jamais le référentiel", async (name, pr) => {
    const { load, completed } = setUp()
    await load(name, pr)

    expect(completed.calls).toBe(0)
  })

  test("un référentiel en échec est journalisé, les leçons sont chargées quand même", async () => {
    const { statuses, logs } = setUp({ referential: fails("base coupée") })

    expect(await statuses("Develop")).toEqual({ [THALES.importName]: "replaced" })
    expect(first(logs)).toEqual(["error", "[contenus] référentiel non complété (Error : base coupée)"])
  })

  test("les rapports en cours d'un chargement interrompu passent en échec, le journal dit combien", async () => {
    const { statuses, logs, failedRunning } = setUp({ orphans: ["abc", "def"] })

    expect(await statuses("Develop")).toEqual({ [THALES.importName]: "replaced" })
    expect(failedRunning).toEqual([{ kind: KIND, prefix: PREFIX, at: NOW }])
    expect(logs).toContainEqual(["warn", "[contenus] 2 import(s) d'un chargement interrompu passé(s) en échec : abc, def"])
  })

  test("un nettoyage en échec est journalisé, les leçons sont chargées quand même", async () => {
    const { statuses, logs } = setUp({ reports: { failRunningNamed: fails("base coupée") } })

    expect(await statuses()).toEqual({ [THALES.importName]: "loaded" })
    expect(logs).toContainEqual(["error", "[contenus] imports interrompus non nettoyés (Error : base coupée)"])
  })

  test("sans rapport orphelin, le journal n'en dit rien ; Staging nettoie aussi les siens", async () => {
    const { load, logs, failedRunning } = setUp()
    await load()

    expect(failedRunning).toHaveLength(1)
    expect(logs.filter(([, line]) => line.includes("interrompu"))).toEqual([])
  })
})
