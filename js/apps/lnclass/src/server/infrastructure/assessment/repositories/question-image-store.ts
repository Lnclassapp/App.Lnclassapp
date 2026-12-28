import { db, transaction } from "@lnclass/db"
import type { ImageState, QuestionImageStorePort, StoredImage } from "@lnclass/domain/assessment/ports/question-image-store-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { FileNotFoundError, fileStore } from "#server/infrastructure/shared/file-store.ts"

const EXTENSIONS: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }

const fileOf = (imageId: number) => ({ recordType: "Orm::QuestionImage", recordId: imageId, name: "file" }) as const

/** Les images de question : une ligne question_images et son fichier sur le service de stockage (ADR-0105). */
export class QuestionImageStore implements QuestionImageStorePort {
  async store({
    data,
    contentType,
    width,
    height,
  }: {
    data: Uint8Array
    contentType: string
    width: number
    height: number
  }): Promise<StoredImage> {
    const extension = EXTENSIONS[contentType]
    if (extension === undefined) throw new RangeError(`type d'image inconnu : ${contentType}`)
    return transaction(async () => {
      const now = new Date()
      const { id, public_id } = await db()
        .insertInto("question_images")
        .values({
          public_id: newPublicId(),
          content_type: contentType,
          byte_size: data.byteLength,
          width,
          height,
          created_at: now,
          updated_at: now,
        })
        .returning(["id", "public_id"])
        .executeTakeFirstOrThrow()
      await fileStore.attach({ ...fileOf(id), filename: `image.${extension}`, contentType, data, metadata: { analyzed: true } })
      return { publicId: public_id, width, height }
    })
  }

  /** L'exercice se lit dans la même requête que la ligne ; le fichier, jamais. */
  async find({ publicId }: { publicId: string }): Promise<ImageState | null> {
    const image = await db()
      .selectFrom("question_images")
      .leftJoin("questions", "questions.id", "question_images.question_id")
      .leftJoin("exercises", "exercises.id", "questions.exercise_id")
      .select(["question_images.content_type as contentType", "exercises.public_id as exercisePublicId"])
      .where("question_images.public_id", "=", publicId)
      .executeTakeFirst()
    return image ?? null
  }

  async download({ publicId }: { publicId: string }): Promise<Uint8Array | null> {
    const image = await db().selectFrom("question_images").select("id").where("public_id", "=", publicId).executeTakeFirst()
    if (!image) return null
    try {
      return (await fileStore.read(fileOf(image.id)))?.data ?? null
    } catch (error) {
      // La ligne du blob existe, pas son fichier (bucket vidé) : comme une ligne sans blob, la route répond 404 et le journalise.
      if (error instanceof FileNotFoundError) return null
      throw error
    }
  }

  /**
   * Chaque image est verrouillée (skip locked : une image en cours de rattachement est laissée) puis relue sans question avant
   * d'être détruite : une image rattachée entre la lecture et la purge ne perd pas son fichier.
   */
  async purgeOrphans({ before }: { before: Date }): Promise<number> {
    let purged = 0
    for (const id of await this.orphanIds(before)) if (await purgeOrphan(id)) purged += 1
    return purged
  }

  protected async orphanIds(before: Date): Promise<number[]> {
    const orphans = await db()
      .selectFrom("question_images")
      .select("id")
      .where("question_id", "is", null)
      .where("created_at", "<", before)
      .execute()
    return orphans.map(({ id }) => id)
  }
}

const purgeOrphan = (id: number): Promise<boolean> =>
  transaction(async () => {
    const orphan = await db()
      .selectFrom("question_images")
      .select("id")
      .where("id", "=", id)
      .where("question_id", "is", null)
      .forUpdate()
      .skipLocked()
      .executeTakeFirst()
    if (orphan) await destroyQuestionImage(id)
    return orphan !== undefined
  })

/** destroy! : l'attache et la ligne partent ensemble ; le fichier, après la validation de la transaction. */
export const destroyQuestionImage = (id: number): Promise<void> =>
  transaction(async () => {
    await fileStore.detach(fileOf(id))
    await db().deleteFrom("question_images").where("id", "=", id).execute()
  })
