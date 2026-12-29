import { createHash } from "node:crypto"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { type Hash, isBlank, isHash, toArray } from "@lnclass/domain/catalog/entities/ruby-text"
import type { LessonFile, LessonSourcePort } from "@lnclass/domain/catalog/ports/lesson-source-port"
import { parseJson } from "@lnclass/domain/catalog/use-cases/parse-json"
import { log } from "#server/http/log.ts"
import { RAILS_ROOT } from "./rails-root.ts"

const PREFIX = "chargement-automatique"

/** Les leçons du dépôt au format 3 : <niveau>/<matière>/<fichier>.json. */
export class RepositoryLessonSource implements LessonSourcePort {
  readonly #root: string
  readonly #logger: { warn(message: string): void }

  constructor({ root = join(RAILS_ROOT, "docs/contenus/lecons-traitees"), logger = log }: LessonSourceOptions = {}) {
    this.#root = root
    this.#logger = logger
  }

  async lessons(): Promise<LessonFile[]> {
    const lessons: LessonFile[] = []
    for (const path of await this.#paths()) {
      const lesson = await this.#lessonFile(path)
      if (lesson) lessons.push(lesson)
    }
    return lessons
  }

  /** Dir.glob ne rend ni les fichiers cachés ni ceux d'un dossier caché ; un dossier « x.json » y est, et sa lecture échoue plus loin. */
  async #paths(): Promise<[level: string, material: string, file: string][]> {
    const found: [string, string, string][] = []
    for (const level of await visible(this.#root))
      for (const material of await visible(join(this.#root, level)))
        for (const file of await visible(join(this.#root, level, material))) if (file.endsWith(".json")) found.push([level, material, file])
    // Pathname se compare dossier par dossier : « a/x » passe avant « a-b/x ».
    const key = (path: string[]): Buffer => Buffer.from(path.join("\0"))
    return found.sort((a, b) => Buffer.compare(key(a), key(b)))
  }

  /** Un fichier illisible (JSON, lecture) ou d'un autre format n'est pas une leçon à charger : les autres restent chargées. */
  async #lessonFile([level, material, file]: [string, string, string]): Promise<LessonFile | null> {
    const path = join(this.#root, level, material, file)
    try {
      const bytes = await readFile(path)
      const course = this.#v3Course(decode(bytes), path)
      if (!course) return null
      return {
        importName: `${PREFIX}-${level}-${material}-${file}`,
        checksumSha256: createHash("sha256").update(bytes).digest("hex"),
        // Décodé à la demande : 497 leçons gardées en texte prennent 200 Mo du tas, et Node passe alors son temps à le nettoyer.
        get content() {
          return decode(bytes)
        },
        levelDirectory: level,
        subjects: isPresent(course.subjects),
      }
    } catch (error) {
      this.#logger.warn(`[contenus] fichier de leçon illisible, ignoré : ${path} (${classOf(error)})`)
      return null
    }
  }

  /** L'unique cours d'un fichier au format 3, null sinon : le mode et la clé ne se lisent que sur une leçon (ADR-0123). */
  #v3Course(content: string, path: string): Hash | null {
    const document = parseJson(content)
    if (!isHash(document) || document.version !== ImportKind.COURSE_TREE_VERSION) return null
    const courses = toArray(document.courses)
    if (courses.length > 1) {
      this.#logger.warn(`[contenus] fichier de plusieurs leçons, ignoré : ${path}`)
      return null
    }
    const [course] = courses
    return isHash(course) ? course : null
  }
}

type LessonSourceOptions = { readonly root?: string; readonly logger?: { warn(message: string): void } }

const decode = (bytes: Buffer): string => new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes)

const visible = async (directory: string): Promise<string[]> => {
  try {
    return (await readdir(directory)).filter((name) => !name.startsWith("."))
  } catch (error) {
    // Un fichier là où un dossier est attendu, ou un dossier absent, ne donne rien à Dir.glob.
    if (codeOf(error) === "ENOTDIR" || codeOf(error) === "ENOENT") return []
    throw error
  }
}

const isPresent = (value: unknown): boolean => {
  if (value == null || value === false) return false
  if (typeof value === "string") return !isBlank(value)
  return typeof value !== "object" || Object.keys(value).length > 0
}

const codeOf = (error: unknown): string | null =>
  error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : null
const classOf = (error: unknown): string => codeOf(error) ?? (error instanceof Error ? error.name : typeof error)
