import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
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
  for (const name of ["app-1a2b.js", "app-1a2b.css", "photo.png", "photo.webp", "lecon.mp3"])
    await writeFile(join(root, "assets", `gros-${name}`), "a".repeat(5000))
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

it("un programme part compressé, une fois, et le dit aux caches ; une image ou un son part tel quel", async () => {
  const headers = { "Accept-Encoding": "gzip, br" }
  for (const name of ["app-1a2b.js", "app-1a2b.css"]) {
    const packed = await app.request(`/assets/gros-${name}`, { headers })
    expect([packed.status, packed.headers.get("Content-Encoding"), packed.headers.get("Vary")], name).toEqual([
      200,
      "gzip",
      "Accept-Encoding",
    ])
    const body = Buffer.from(await packed.arrayBuffer())
    expect(body.length).toBeLessThan(500)
    expect(gunzipSync(body).toString()).toBe("a".repeat(5000))
    const plain = await app.request(`/assets/gros-${name}`)
    expect([plain.headers.get("Content-Encoding"), (await plain.text()).length], name).toEqual([null, 5000])
  }
  for (const name of ["photo.png", "photo.webp", "lecon.mp3"]) {
    const raw = await app.request(`/assets/gros-${name}`, { headers })
    expect([raw.status, raw.headers.get("Content-Encoding"), (await raw.text()).length], name).toEqual([200, null, 5000])
  }
})

it("rien ne sort du dossier", async () => {
  for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt", "/absent.js", "/assets/a%00.js"])
    expect((await read(path))[0], path).toBe(404)
  expect(publicFiles(join(folder, "absent"))).toBeNull()
})

it("les fichiers laissés par Rails : après ceux de Node, sous /assets seulement, et rien ne sort de leur dossier", async () => {
  const rails = join(folder, "rails")
  await mkdir(join(rails, "blog"), { recursive: true })
  await writeFile(join(folder, "hors-assets.txt"), "dehors")
  for (const name of ["app-1a2b.js", "application-9f8e.js", "blog/partage-3c4d.png"]) await writeFile(join(rails, name), `rails ${name}`)
  const root = join(folder, "client")
  const both = await createApp({ routes: {}, assets: publicFiles(root, rails) })
  const get = async (path: string) => {
    const reply = await both.request(path)
    return [reply.status, reply.headers.get("Cache-Control"), await reply.text()]
  }
  const year = "public, max-age=31536000"
  expect(await get("/assets/app-1a2b.js")).toEqual([200, year, "assets/app-1a2b.js"])
  for (const name of ["application-9f8e.js", "blog/partage-3c4d.png"])
    expect(await get(`/assets/${name}`)).toEqual([200, year, `rails ${name}`])
  expect((await both.request("/assets/blog/partage-3c4d.png")).headers.get("Content-Type")).toBe("image/png")
  for (const path of [
    "/application-9f8e.js",
    "/blog/partage-3c4d.png",
    "/assets/absent.js",
    "/assets/blog",
    "/assets/../hors-assets.txt",
    "/assets/..%2fhors-assets.txt",
    "/assets/%2e%2e/hors-assets.txt",
    "/assets//../hors-assets.txt",
    "/assets/..%5chors-assets.txt",
    "/assets/a%00.js",
  ])
    expect((await get(path))[0], path).toBe(404)
  // Sans le réglage, ou avec un dossier absent, rien ne change.
  for (const missing of [null, join(folder, "absent")]) {
    const alone = await createApp({ routes: {}, assets: publicFiles(root, missing) })
    expect((await alone.request("/assets/application-9f8e.js")).status).toBe(404)
  }
})
