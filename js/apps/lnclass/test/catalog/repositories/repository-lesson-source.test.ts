import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, expect, test } from "vitest"
import { RAILS_ROOT } from "#server/infrastructure/catalog/repositories/rails-root.ts"
import { RepositoryLessonSource } from "#server/infrastructure/catalog/repositories/repository-lesson-source.ts"

let root = ""
let warnings: string[] = []
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "lecons-"))
  warnings = []
})
afterEach(() => rm(root, { recursive: true, force: true }))

const lessons = () => new RepositoryLessonSource({ root, logger: { warn: (message) => warnings.push(message) } }).lessons()
const write = async (path: string, content: unknown) => {
  await mkdir(dirname(join(root, path)), { recursive: true })
  await writeFile(join(root, path), typeof content === "string" ? content : JSON.stringify(content))
}
const lesson = (subjects: unknown[] = [{ title: "S" }], version = 3) => ({
  format: "lnclass.course-tree",
  version,
  courses: [{ name: "L", subjects }],
})

test("garde les leçons v3 avec sujets, nommées d'après leurs dossiers, avec l'empreinte du fichier", async () => {
  const content = JSON.stringify(lesson(), null, 2)
  await write("3eme/mathematiques/thales.json", content)

  expect(await lessons()).toEqual([
    {
      importName: "chargement-automatique-3eme-mathematiques-thales.json",
      checksumSha256: createHash("sha256").update(content).digest("hex"),
      content,
      levelDirectory: "3eme",
      subjects: true,
    },
  ])
})

test("garde aussi une leçon v3 sans sujet, notée ainsi, avec son dossier de niveau", async () => {
  await write("tle-c/mathematiques/sans-sujet.json", lesson([]))
  await write("tle-c/mathematiques/sans-cle.json", { version: 3, courses: [{ name: "L" }] })

  expect((await lessons()).map(({ importName, levelDirectory, subjects }) => [importName, levelDirectory, subjects])).toEqual([
    ["chargement-automatique-tle-c-mathematiques-sans-cle.json", "tle-c", false],
    ["chargement-automatique-tle-c-mathematiques-sans-sujet.json", "tle-c", false],
  ])
})

test("ignore une leçon d'une autre version, un fichier illisible et une forme inattendue", async () => {
  await write("3eme/mathematiques/ancienne.json", lesson(undefined, 2))
  await write("3eme/mathematiques/cassee.json", "{ pas du json")
  await write("3eme/mathematiques/liste.json", "[]")
  await write("3eme/mathematiques/cours-vide.json", { version: 3, courses: [] })
  await write("3eme/mathematiques/cours-texte.json", { version: 3, courses: ["x"] })
  await write("3eme/direct.json", lesson())

  expect(await lessons()).toEqual([])
  expect(warnings).toEqual([
    `[contenus] fichier de leçon illisible, ignoré : ${join(root, "3eme/mathematiques/cassee.json")} (SyntaxError)`,
  ])
})

test("liste les leçons dans un ordre stable", async () => {
  for (const path of ["3eme/mathematiques/b", "3eme/mathematiques/a", "2nde/mathematiques/c"]) await write(`${path}.json`, lesson())

  expect((await lessons()).map(({ importName }) => importName.replace(/^chargement-automatique-|\.json$/g, ""))).toEqual([
    "2nde-mathematiques-c",
    "3eme-mathematiques-a",
    "3eme-mathematiques-b",
  ])
})

// ADR-0134 §8 : les leçons sont téléchargées à la version de docs/contenus/VERSION, absentes d'une copie neuve du dépôt.
const isDownloaded = existsSync(join(RAILS_ROOT, "docs/contenus/lecons-traitees"))
test.skipIf(!isDownloaded)("les leçons du dépôt comprennent Thalès", async () => {
  expect((await new RepositoryLessonSource().lessons()).map(({ importName }) => importName)).toContain(
    "chargement-automatique-3eme-mathematiques-proprietes-de-thales-dans-un-triangle.json",
  )
})

test("saute avec un avertissement un fichier de plusieurs leçons ou illisible, et garde les autres", async () => {
  await write("tle-c/mathematiques/deux.json", { ...lesson([]), courses: [{ name: "L" }, { name: "M" }] })
  await write("tle-c/mathematiques/bonne.json", lesson([]))
  await mkdir(join(root, "tle-c/mathematiques/dossier.json"))

  expect((await lessons()).map(({ importName }) => importName)).toEqual(["chargement-automatique-tle-c-mathematiques-bonne.json"])
  expect(warnings).toEqual([
    `[contenus] fichier de plusieurs leçons, ignoré : ${join(root, "tle-c/mathematiques/deux.json")}`,
    `[contenus] fichier de leçon illisible, ignoré : ${join(root, "tle-c/mathematiques/dossier.json")} (EISDIR)`,
  ])
})
