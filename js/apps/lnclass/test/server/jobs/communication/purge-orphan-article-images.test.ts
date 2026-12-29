import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { afterEach, expect, it } from "vitest"
import { captureLogs } from "#server/http/log.ts"
import purge from "#server/jobs/communication/purge-orphan-article-images.job.ts"
import { createArticle, createArticleImage, HOUR, rows, testStorage } from "../../../communication/repositories/support.ts"
import { withDatabase } from "../../../support/index.ts"

testStorage()
withDatabase()
afterEach(() => captureLogs(null))

const ago = (hours: number) => new Date(Date.now() - hours * HOUR)
const ids = async (table: "article_images" | "active_storage_blobs") => (await rows(table)).map(({ id }) => id).sort((a, b) => a - b)
const run = () => purge.perform({} as never)

it(
  "une image non rattachée est gardée à 47 h, supprimée à 49 h avec son fichier ; une image rattachée ou une couverture, jamais",
  inRollback(async () => {
    const recent = await createArticleImage({ created_at: ago(47) })
    const cover = await createArticleImage({ created_at: ago(49) })
    const detached = await createArticleImage({ created_at: ago(72) })
    const { id } = await createArticle({ status: "draft", cover_image_id: cover.id })
    await createArticle({ cover_image_id: detached.id })
    await db().updateTable("article_images").set({ article_id: null }).where("id", "=", detached.id).execute()
    const cited = await createArticleImage({ created_at: ago(49), article_id: id })
    const blobs = await ids("active_storage_blobs")
    await createArticleImage({ created_at: ago(49) })

    expect(purge.cron).toBe("30 3 * * *")
    expect(await run()).toBe(1)
    expect(await ids("article_images")).toEqual([recent, cover, detached, cited].map((image) => image.id))
    expect(await ids("active_storage_blobs")).toEqual(blobs)
  }),
)

it(
  "le nombre d'images supprimées est journalisé, zéro compris",
  inRollback(async () => {
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    for (let number = 0; number < 2; number++) await createArticleImage({ created_at: ago(49) })
    expect([await run(), await run()]).toEqual([2, 0])
    const told = lines.filter((line) => line.includes("orphan_article_images_purged"))
    expect(told).toEqual([expect.stringContaining('"rows":2'), expect.stringContaining('"rows":0')])
  }),
)
