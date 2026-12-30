import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { db, isUniqueViolation, transaction } from "@lnclass/db"
import { inRollback, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, beforeAll, expect, test } from "vitest"
import { config, configure } from "#server/config.ts"
import { destroyQuestionImage, QuestionImageStore } from "#server/infrastructure/assessment/repositories/question-image-store.ts"
import { count, exerciseWith, holding, minutesBefore, one, photo, questionImage } from "./support.ts"

let drop: () => Promise<void>
let root: string
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "question-images-"))
  configure({ ...config(), storage: { service: "test", root, bucket: null } })
  drop = (await useTestDatabase()).drop
})
afterAll(async () => {
  configure(null)
  await drop()
  await rm(root, { recursive: true, force: true })
})

const store = new QuestionImageStore()
const AT = new Date("2026-09-25T10:00:00Z")
const hoursAgo = (hours: number) => minutesBefore(AT, hours * 60)
const upload = async () => store.store({ data: await photo("photo_lossy.webp"), contentType: "image/webp", width: 64, height: 48 })
const questionOf = async (count = 1) => {
  const exercise = await exerciseWith({}, count)
  const [question] = exercise.questions
  if (!question) throw new Error("question attendue")
  return { exercise, question }
}
const blobOf = (imageId: number) =>
  db()
    .selectFrom("active_storage_attachments as attachment")
    .innerJoin("active_storage_blobs as blob", "blob.id", "attachment.blob_id")
    .selectAll("blob")
    .where("attachment.record_type", "=", "Orm::QuestionImage")
    .where("attachment.name", "=", "file")
    .where("attachment.record_id", "=", imageId)
    .executeTakeFirst()
const isStored = async (key: string) => (await readdir(root, { recursive: true })).some((path) => path.endsWith(key))
const keyOf = async (imageId: number) => (await blobOf(imageId))?.key ?? "sans-fichier"

test(
  "store garde les octets, sans analyse, rattachés à aucune question",
  inRollback(async () => {
    const data = await photo("photo_lossy.webp")
    const stored = await upload()
    const image = await db().selectFrom("question_images").selectAll().where("public_id", "=", stored.publicId).executeTakeFirstOrThrow()
    const blob = await blobOf(image.id)

    expect(stored).toEqual({ publicId: image.public_id, width: 64, height: 48 })
    expect([image.question_id, image.content_type, image.width, image.height, image.byte_size, image.public_id.length]).toEqual([
      null,
      "image/webp",
      64,
      48,
      data.byteLength,
      14,
    ])
    expect([blob?.filename, blob?.content_type]).toEqual(["image.webp", "image/webp"])
    expect(JSON.parse(blob?.metadata ?? "{}")).toEqual({ identified: true, analyzed: true })
    expect(await store.download({ publicId: stored.publicId })).toEqual(data)
  }),
)

test(
  "store refuse un format inconnu sans rien écrire",
  inRollback(async () => {
    const gif = store.store({ data: new Uint8Array(3), contentType: "image/gif", width: 1, height: 1 })

    await expect(gif).rejects.toThrow(RangeError)
    expect(await count("question_images")).toBe(0)
  }),
)

test(
  "find rend le format et l'exercice ; null pour une image inconnue",
  inRollback(async () => {
    const { exercise, question } = await questionOf()
    const attached = await questionImage({ question_id: question.id }, "photo.png")
    const orphan = await questionImage()

    expect(await store.find({ publicId: attached.public_id })).toEqual({ contentType: "image/png", exercisePublicId: exercise.public_id })
    expect(await store.find({ publicId: orphan.public_id })).toEqual({ contentType: "image/jpeg", exercisePublicId: null })
    expect(await store.find({ publicId: "inconnu0000000" })).toBeNull()
  }),
)

test(
  "download : null pour une image inconnue, ou dont le fichier manque alors que la ligne du blob existe",
  inRollback(async () => {
    const image = await questionImage()
    expect(await store.download({ publicId: image.public_id })).toEqual(await photo("photo.jpg"))
    const key = await keyOf(image.id)
    await rm(join(root, key.slice(0, 2), key.slice(2, 4), key))

    expect(await store.download({ publicId: image.public_id })).toBeNull()
    expect(await store.download({ publicId: "inconnu0000000" })).toBeNull()
  }),
)

test(
  "purgeOrphans supprime les orphelines anciennes seulement, fichier compris",
  inRollback(async () => {
    const old = await questionImage({ created_at: hoursAgo(49) })
    const limit = await questionImage({ created_at: hoursAgo(48) })
    const recent = await questionImage({ created_at: hoursAgo(47) })
    const attached = await questionImage({ question_id: (await questionOf()).question.id, created_at: hoursAgo(24 * 30) })
    const key = await keyOf(old.id)
    expect(await isStored(key)).toBe(true)

    expect(await store.purgeOrphans({ before: hoursAgo(48) })).toBe(1)

    const left = await db().selectFrom("question_images").select("id").orderBy("id").execute()
    expect(left.map(({ id }) => id)).toEqual([limit.id, recent.id, attached.id])
    const blobs = await db().selectFrom("active_storage_blobs").select("key").where("key", "=", key).execute()
    expect([blobs.length, await isStored(key)]).toEqual([0, false])
    for (const { id } of [limit, recent, attached]) expect(await isStored(await keyOf(id))).toBe(true)
  }),
)

test(
  "purgeOrphans laisse l'image rattachée entre la lecture des orphelines et la purge",
  inRollback(async () => {
    const raced = await questionImage({ created_at: hoursAgo(49) })
    const { question } = await questionOf()
    class RacedStore extends QuestionImageStore {
      protected override async orphanIds(before: Date) {
        const ids = await super.orphanIds(before)
        await db().updateTable("question_images").set({ question_id: question.id }).where("id", "=", raced.id).execute()
        expect(ids).toEqual([raced.id])
        return ids
      }
    }

    expect(await new RacedStore().purgeOrphans({ before: hoursAgo(48) })).toBe(0)
    expect((await one("question_images", raced.id)).question_id).toBe(question.id)
    expect(await isStored(await keyOf(raced.id))).toBe(true)
  }),
)

test("purgeOrphans passe, sans attendre, l'image qu'une autre transaction rattache", async () => {
  const image = await questionImage({ created_at: hoursAgo(49) })
  const { question } = await questionOf()

  // Une autre connexion : la purge ne voit pas encore le rattachement, seul le verrou l'arrête.
  const attaching = await holding(() =>
    db().updateTable("question_images").set({ question_id: question.id }).where("id", "=", image.id).execute(),
  )
  const purged = await store.purgeOrphans({ before: hoursAgo(48) })
  attaching.release()
  await attaching.done

  expect(purged).toBe(0)
  expect((await one("question_images", image.id)).question_id).toBe(question.id)
  expect(await isStored(await keyOf(image.id))).toBe(true)
})

test("une destruction annulée garde la ligne et le fichier", async () => {
  const image = await questionImage()
  const key = await keyOf(image.id)

  const undone = transaction(async () => {
    await destroyQuestionImage(image.id)
    throw new Error("annulé")
  })

  await expect(undone).rejects.toThrow("annulé")
  expect([await count("question_images", { id: image.id }), await keyOf(image.id), await isStored(key)]).toEqual([1, key, true])
})

test(
  "une question a au plus une image",
  inRollback(async () => {
    const { question } = await questionOf()
    await questionImage({ question_id: question.id })

    await expect(questionImage({ question_id: question.id })).rejects.toSatisfy((error) => isUniqueViolation(error))
  }),
)
