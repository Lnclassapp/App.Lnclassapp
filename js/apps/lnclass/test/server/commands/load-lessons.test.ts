import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db, sql } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import type { LessonGuard } from "@lnclass/domain/catalog/use-cases/load-repository-lessons"
import pg from "pg"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { loadLessons } from "#server/commands/load-lessons.ts"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { contentAuthor, countOf, FIXTURES, rows, seedReferential, testDatabase, testStorage } from "../../catalog/repositories/support.ts"

// Les cas de test/integration/catalog/automatic_lesson_load_test.rb, sur une vraie base et un vrai fichier de leçon.
testDatabase()
testStorage()

const FILE = "barycentre-et-lignes-de-niveaux.json"
const NAME = `chargement-automatique-tle-c-mathematiques-${FILE}`
const LESSON = readFileSync(join(FIXTURES, "lecons_v3", FILE), "utf8")
const NOTHING = "0 créée(s), 0 ignorée(s) (déjà présente), 0 remplacée(s), 0 à sujets rechargée(s), 0 inchangée(s), 0 republiée(s)"

let root = ""
let logs: string[] = []

/** Un dossier des leçons réduit à une leçon du programme. */
const keepLesson = (content: string): void => {
  const folder = join(root, "tle-c/mathematiques")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, FILE), content)
}

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "lecons-"))
  keepLesson(LESSON)
  logs = []
  captureLogs((line) => logs.push(line))
  // Le verrou se prend dans la base du test, sur une connexion à part.
  const url = new URL(config().database.url)
  url.pathname = `/${(await sql<{ name: string }>`SELECT current_database() AS name`.execute(db())).rows[0]?.name}`
  configure({ ...config(), database: { ...config().database, url: url.href } })
})
afterEach(() => {
  vi.restoreAllMocks()
  configure(null)
  captureLogs(null)
  rmSync(root, { recursive: true, force: true })
})

const load = async (environmentName: string | null = "Staging", given: { prEnvironment?: boolean } = {}): Promise<string[]> => {
  const said: string[] = []
  await loadLessons({ root, environmentName, prEnvironment: false, ...given, say: (message) => said.push(message) })
  return said
}
const contents = () => countOf("courses", "essentials", "exercises", "questions", "import_reports", "audit_events")

describe("le chargement des leçons du dépôt", () => {
  it(
    "crée et publie une leçon absente ; relancé, il ne change rien",
    inRollback(async () => {
      await seedReferential()
      const author = await contentAuthor()

      const [first, ...others] = await load("Develop")
      expect(first).toMatch(/^1 leçon\(s\) examinée\(s\) : 1 créée\(s\), .* 0 en échec ou incomplète\(s\)\.$/)
      expect(others).toEqual([`${NAME} : created`])
      const [course] = await rows("courses")
      expect(course).toMatchObject({ status: "published" })
      for (const table of ["essentials", "exercises"] as const) {
        const written = await rows(table)
        expect(written.length).toBeGreaterThan(0)
        expect(new Set(written.map(({ status }) => status))).toEqual(new Set(["published"]))
      }
      expect(await rows("import_reports")).toMatchObject([
        { kind: "course_tree", status: "completed", imported_by_id: author.id, imported_count: 1, error_count: 0 },
      ])

      const before = await contents()
      expect(await load("Develop")).toEqual([
        "1 leçon(s) examinée(s) : 0 créée(s), 0 ignorée(s) (déjà présente), 0 remplacée(s), 0 à sujets rechargée(s), " +
          "1 inchangée(s), 0 republiée(s), 0 en échec ou incomplète(s).",
        `${NAME} : unchanged`,
      ])
      expect(await contents()).toEqual(before)
    }),
  )

  it(
    "Staging laisse intacte une leçon déjà présente dont le fichier a changé ; Develop la remplace entière",
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      await load()
      const [course] = await rows("courses")
      keepLesson(`${LESSON}\n`)

      expect((await load()).at(-1)).toBe(`${NAME} : ignored`)
      expect(await rows("courses")).toEqual([course])

      expect((await load("Develop")).at(-1)).toBe(`${NAME} : replaced`)
      expect(await rows("courses")).toMatchObject([{ name: course?.name, status: "published" }])
      expect((await load("Develop")).at(-1)).toBe(`${NAME} : unchanged`)
    }),
  )

  it(
    "reprend une publication interrompue, sans nouvelle ligne d'import",
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      await load("Develop")
      await db().updateTable("exercises").set({ status: "draft", published_at: null }).execute()

      expect((await load("Develop")).at(-1)).toBe(`${NAME} : republished`)
      expect(new Set((await rows("exercises")).map(({ status }) => status))).toEqual(new Set(["published"]))
      expect(await rows("import_reports")).toHaveLength(1)
    }),
  )

  it.each([
    ["en production", "production", false],
    ["en production, quelle que soit la casse", "PRODUCTION", false],
    ["dans un environnement de PR", "Develop", true],
    ["sans nom d'environnement", "", false],
  ] as const)("ne charge rien %s", (_where, environment, prEnvironment) =>
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      expect(await load(environment, { prEnvironment })).toEqual(["environnement sans chargement automatique : rien n'est chargé."])
      expect(await countOf("courses", "import_reports")).toEqual([0, 0])
    })(),
  )

  it(
    "un nom d'environnement inconnu ne charge rien et laisse une ligne refusée",
    inRollback(async () => {
      await contentAuthor()
      expect(await load("Recette")).toEqual([
        "environnement non reconnu (Recette) : rien n'est chargé, une ligne refusée est dans Imports.",
      ])
      expect(await countOf("courses", "import_reports")).toEqual([0, 1])
    }),
  )

  it(
    "sans membre de l'équipe actif, ne charge rien et le dit",
    inRollback(async () => {
      await seedReferential()
      await create("users", { role: "student" })
      expect(await load()).toEqual(["aucun membre d'équipe actif : rien n'est chargé."])
      expect(await countOf("courses", "import_reports")).toEqual([0, 0])
    }),
  )

  it(
    "sans dossier de leçons, le dit et n'échoue pas",
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      rmSync(root, { recursive: true })
      expect(await load()).toEqual([`0 leçon(s) examinée(s) : ${NOTHING}, 0 en échec ou incomplète(s).`])
    }),
  )
})

describe("ce que le chargement rend à qui l'appelle", () => {
  const report = (environmentName = "Develop", guard?: LessonGuard) =>
    loadLessons({ root, environmentName, prEnvironment: false, say: () => {}, ...(guard && { guard }) })

  it(
    "loaded, avec les leçons examinées et celles en échec",
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      expect(await report()).toEqual({ outcome: "loaded", examined: 1, failed: 0 })
      keepLesson(LESSON.replace('"level_name": "Tle"', '"level_name": "Niveau inconnu"'))
      expect(await report()).toEqual({ outcome: "loaded", examined: 1, failed: 1 })
      rmSync(root, { recursive: true })
      expect(await report()).toEqual({ outcome: "loaded", examined: 0, failed: 0 })
    }),
  )

  it(
    "skipped sans rien à charger ou sans auteur, refused ailleurs, interrupted en panne",
    inRollback(async () => {
      expect(await report("production")).toEqual({ outcome: "skipped", examined: 0, failed: 0 })
      expect(await report()).toEqual({ outcome: "skipped", examined: 0, failed: 0 })
      await contentAuthor()
      expect(await report("Recette")).toEqual({ outcome: "refused", examined: 0, failed: 0 })
      vi.spyOn(UserRepository.prototype, "oldestActiveTeamActor").mockRejectedValue(new Error("base coupée"))
      expect(await report()).toEqual({ outcome: "interrupted", examined: 0, failed: 0 })
    }),
  )

  it(
    "la garde donnée est suivie jusqu'au bout",
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      await report()
      const [course] = await rows("courses")
      keepLesson(`${LESSON}\n`)
      await report("Develop", { mayReplace: async () => false, mayRepublish: async () => false })
      expect(await rows("courses")).toEqual([course])
      expect(await rows("import_reports")).toHaveLength(1)
    }),
  )
})

describe("la sûreté du démarrage", () => {
  /** Une autre session de la même base, comme un autre serveur qui démarre. */
  const otherSession = async <T>(work: (client: pg.Client) => Promise<T>): Promise<T> => {
    const client = new pg.Client({ connectionString: config().database.url })
    await client.connect()
    try {
      return await work(client)
    } finally {
      await client.end()
    }
  }
  const LOCK = "hashtext('contenus:charger')"
  const isFree = () =>
    otherSession(async (client) => (await client.query(`SELECT pg_try_advisory_lock(${LOCK}) AS taken`)).rows[0].taken as boolean)

  it(
    "un autre démarrage tient le verrou : rien n'est chargé, le suivant reprend",
    inRollback(async () => {
      await seedReferential()
      await contentAuthor()
      await otherSession(async (client) => {
        await client.query(`SELECT pg_advisory_lock(${LOCK})`)
        expect(await load()).toEqual([
          "un autre démarrage charge déjà les leçons : rien n'est chargé cette fois, le déploiement suivant reprendra.",
        ])
        expect(await countOf("courses")).toEqual([0])
      })
      expect(logs.join("\n")).toContain("verrou pris par un autre démarrage")
      expect((await load()).at(-1)).toBe(`${NAME} : created`)
      expect(await isFree()).toBe(true)
    }),
  )

  it(
    "une panne est dite et journalisée, sans lever, et le verrou est rendu",
    inRollback(async () => {
      vi.spyOn(UserRepository.prototype, "oldestActiveTeamActor").mockRejectedValue(new Error("base coupée"))
      expect(await load()).toEqual(["chargement automatique interrompu : Error : base coupée"])
      expect(logs.map((line) => JSON.parse(line))).toMatchObject([
        { level: "error", event: "lessons_load", message: "[contenus] chargement automatique interrompu : Error : base coupée" },
      ])
      expect(await isFree()).toBe(true)
    }),
  )

  it("une base injoignable est dite, sans lever", async () => {
    configure({ ...config(), database: { ...config().database, url: "postgres://personne@127.0.0.1:1/rien" } })
    const [said] = await load()
    expect(said).toMatch(/^chargement automatique interrompu : /)
  })
})
