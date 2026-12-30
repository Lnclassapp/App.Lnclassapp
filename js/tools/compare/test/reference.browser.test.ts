import { globSync } from "node:fs"
import { chromium } from "playwright"
import { describe, expect, it } from "vitest"
import { sharedRails } from "../lib/apps.ts"
import { answerOf, railsSide } from "../lib/compare.ts"
import { Copy } from "../lib/databases.ts"
import { storageOf } from "../lib/files.ts"
import { readRoutes, routeOf } from "../lib/routes.ts"
import { hidePort } from "../lib/screens.ts"

// Demande la base de référence et Chromium : à lancer à la main,
// LNCLASS_BROWSER=1 pnpm exec vitest run test/reference.browser.test.ts

describe.runIf(process.env.LNCLASS_BROWSER)("base de référence et Chromium", () => {
  it("efface comme ActiveStorage::PurgeJob un fichier détaché, et lui seul", async () => {
    const copy = await Copy.create(`lnclass_cmp_p${process.pid}_purge`)
    try {
      const blobs = await copy.query<{ id: string }>(
        "SELECT b.id FROM active_storage_blobs b JOIN active_storage_attachments a ON a.blob_id = b.id ORDER BY b.id LIMIT 2",
      )
      const [free, kept] = blobs.map(({ id }) => id)
      expect(kept).toBeDefined()
      await copy.query(`DELETE FROM active_storage_attachments WHERE blob_id = ${free}`)
      for (const id of [free, kept])
        await copy.query(`INSERT INTO solid_queue_jobs (queue_name, class_name, arguments, created_at, updated_at)
          VALUES ('default', 'ActiveStorage::PurgeJob', '{"arguments":[{"_aj_globalid":"gid://lnclass/ActiveStorage::Blob/${id}"}]}', now(), now())`)
      await copy.purge(await copy.touched())
      const { active_storage_blobs: change } = await copy.changes(await copy.touched())
      expect(change?.removed.map(({ id }) => String(id))).toEqual([String(free)])
    } finally {
      await copy.drop()
    }
  })

  it("laisse Rails effacer une photo dans la copie de l'exécution, puis la rend", async () => {
    const [copy, port] = [await Copy.create(`lnclass_cmp_p${process.pid}_photo`), await sharedRails()]
    const restore = copy.restore.bind(copy)
    const files = (): string[] => globSync("**/*", { cwd: storageOf(copy.name) }).sort()
    const seeded = files()
    let left: string[] = []
    copy.restore = (tables) => {
      left = files()
      return restore(tables)
    }
    try {
      const route = routeOf("DELETE", "/profile/photo", readRoutes())
      if (!route) throw new Error("route inconnue")
      await answerOf(railsSide("Rails", port, copy), { route, path: "/profile/photo", role: "student" })
      expect(left.length).toBeLessThan(seeded.length)
      expect(files()).toEqual(seeded)
    } finally {
      await copy.drop()
    }
  }, 120_000)

  it("cache le port dans le texte, les champs et les liens", async () => {
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      const link = "https://localhost:4190/join"
      await page.setContent(`<a href="${link}">${link}</a><a href="https://wa.me/?text=localhost%3A4190">41900</a><input value="${link}">`)
      await page.evaluate(hidePort, 4190)
      expect(await page.content()).not.toMatch(/4190\b/)
      expect(await page.inputValue("input")).toBe("https://localhost:3000/join")
      expect(await page.innerText("a:nth-of-type(2)")).toBe("41900")
    } finally {
      await browser.close()
    }
  })
})
