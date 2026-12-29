import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, expect, it } from "vitest"
import { createApp } from "#server/app.ts"
import type { Router } from "#server/http/env.ts"
import { publicFiles } from "#server/http/public-files.ts"

let folder = ""
let app: Router
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "lnclass-public-"))
  const root = join(folder, "client")
  await mkdir(join(root, "assets"), { recursive: true })
  await writeFile(join(folder, "secret.txt"), "dehors")
  for (const name of ["service-worker.js", "manifest.json", "assets/app-1a2b.js"]) await writeFile(join(root, name), name)
  app = await createApp({ routes: {}, assets: publicFiles(root) })
})
afterAll(() => rm(folder, { recursive: true, force: true }))
const read = async (path: string) => {
  const reply = await app.request(path)
  return [reply.status, reply.headers.get("Cache-Control"), await reply.text()]
}

it("un fichier daté par son nom reste un an ; le programme d'arrière-plan et le manifeste se relisent", async () => {
  const reread = "max-age=0, private, must-revalidate"
  expect(await read("/assets/app-1a2b.js")).toEqual([200, "public, max-age=31536000", "assets/app-1a2b.js"])
  for (const path of ["/service-worker.js", "/service-worker"]) expect(await read(path)).toEqual([200, reread, "service-worker.js"])
  expect(await read("/manifest")).toEqual([200, reread, "manifest.json"])
})

it("rien ne sort du dossier", async () => {
  for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt", "/absent.js", "/assets/a%00.js"])
    expect((await read(path))[0], path).toBe(404)
  expect(publicFiles(join(folder, "absent"))).toBeNull()
})
