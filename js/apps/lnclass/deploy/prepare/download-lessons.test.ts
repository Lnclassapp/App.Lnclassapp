// Les leçons du dépôt public, prises sur un petit serveur local : la bonne version, ou rien n'est touché.
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, beforeEach, expect, it } from "vitest"
import { downloadLessons } from "./download-lessons.ts"

const SHA = "a".repeat(40)
const LESSONS = { "tle-d/maths/limites.json": '{"titre":"Limites"}', "6eme/svt/élan.json": '{"titre":"Élan"}' }

let root: string
let host: string
let answer: { status: number; body: Buffer }
let requests: IncomingMessage[]
const server = createServer((request, response) => {
  requests.push(request)
  response.writeHead(answer.status).end(answer.body)
})

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "lecons-"))
  requests = []
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  server.closeAllConnections()
  await new Promise((resolve) => server.close(resolve))
  rmSync(root, { recursive: true, force: true })
})

const write = (folder: string, files: Record<string, string>): void => {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true })
    writeFileSync(join(folder, name), content)
  }
}

/** Calculée à part du code testé, dans l'ordre des octets : « 6eme » avant « tle-d ». */
const fingerprint = (files: Record<string, string>): string => {
  const sha = (text: string) => createHash("sha256").update(text).digest("hex")
  const lines = Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))
  return sha(lines.map(([name, content]) => `${name}\0${sha(content)}\n`).join(""))
}

/** L'archive de GitHub : tout sous un dossier au nom de la version. */
function serve(files: Record<string, string>, expected = files): void {
  const source = join(root, "source")
  write(join(source, "depot-aaaa"), { "README.md": "à ignorer" })
  write(join(source, "depot-aaaa/lecons"), files)
  spawnSync("tar", ["czf", join(root, "a.tgz"), "-C", source, "depot-aaaa"])
  answer = { status: 200, body: readFileSync(join(root, "a.tgz")) }
  writeFileSync(
    join(root, "VERSION"),
    `# Version figée\ndepot: Lnclassapp/contenus\nsha: ${SHA}\ndate: '2026-12-08T15:09:24Z'\nfichiers: 2\nempreinte: ${fingerprint(expected)}\n`,
  )
}

function serveInstead(status: number, body: string): void {
  serve(LESSONS)
  answer = { status, body: Buffer.from(body) }
}

const target = () => join(root, "contenus/lecons-traitees")
const download = (token?: string) => downloadLessons({ target: target(), versionFile: join(root, "VERSION"), host, token: token ?? "" })
const left = () => readdirSync(join(root, "contenus"))

it("prend les leçons de VERSION, une fois : le second passage ne télécharge rien", async () => {
  serve(LESSONS)
  expect(await download()).toBe("2 leçon(s) téléchargée(s) depuis Lnclassapp/contenus à aaaaaaaaaaaa")
  for (const [name, content] of Object.entries(LESSONS)) expect(readFileSync(join(target(), name), "utf8")).toBe(content)
  expect(await download()).toBe("leçons déjà à la version aaaaaaaaaaaa")
  expect(requests.map(({ url }) => url)).toEqual([`/Lnclassapp/contenus/tar.gz/${SHA}`])
  expect(left()).toEqual(["lecons-traitees"])
})

it("remplace une autre version entière, et efface le reste d'un passage coupé", async () => {
  write(target(), { "tle-d/maths/ancienne.json": "{}" })
  write(join(root, "contenus/.lecons-traitees.coupe"), { "reste.json": "{}" })
  serve(LESSONS)
  await download()
  expect(readdirSync(join(target(), "tle-d/maths"))).toEqual(["limites.json"])
  expect(left()).toEqual(["lecons-traitees"])
})

const refusals: [string, () => void, RegExp][] = [
  ["une empreinte différente", () => serve(LESSONS, { ...LESSONS, "tle-d/maths/limites.json": "{}" }), /empreinte de VERSION/],
  ["un fichier mal rangé", () => serve({ ...LESSONS, "tle-d/notes.txt": "x" }), /1 fichier\(s\) mal rangé/],
  ["une version introuvable", () => serveInstead(404, ""), /réponse 404/],
  ["une archive illisible", () => serveInstead(200, "coupée"), /./],
  ["un sha court", () => writeFileSync(join(root, "VERSION"), "sha: abc\n"), /commit complet/],
  ["aucune version", () => {}, /absent : aucune version/],
]
it.each(refusals)("refuse %s, sans toucher au dossier", async (_case, arrange, reason) => {
  write(target(), { "tle-d/maths/ancienne.json": "{}" })
  arrange()
  await expect(download()).rejects.toThrow(reason)
  expect(readdirSync(join(target(), "tle-d/maths"))).toEqual(["ancienne.json"])
  expect(left()).toEqual(["lecons-traitees"])
})

it("n'envoie le jeton que s'il est rempli, et ne le cite jamais", async () => {
  serveInstead(404, "")
  const errors = [await download("  ").catch(String), await download("jeton-de-test").catch(String)]
  expect(requests.map(({ headers }) => headers.authorization)).toEqual([undefined, "Bearer jeton-de-test"])
  expect(errors.join()).not.toContain("jeton-de-test")
})
