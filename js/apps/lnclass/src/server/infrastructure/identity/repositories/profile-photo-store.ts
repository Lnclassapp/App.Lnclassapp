import { db } from "@lnclass/db"
import type { ProfilePhotoStorePort, StoredPhoto } from "@lnclass/domain/identity/ports/profile-photo-store-port"
import { log } from "#server/http/log.ts"
import { FileNotFoundError, fileStore } from "#server/infrastructure/shared/file-store.ts"

const EXTENSIONS: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }

const photoOf = (userId: number) => ({ recordType: "Orm::User", recordId: userId, name: "photo" }) as const

export class ProfilePhotoStore implements ProfilePhotoStorePort {
  /** Le domaine a déjà lu le format dans les octets : pas d'identification, et le blob naît analysé. L'ancien fichier est effacé. */
  async attach({ userId, data, contentType }: { userId: number; data: Uint8Array; contentType: string }): Promise<boolean> {
    const extension = EXTENSIONS[contentType]
    if (extension === undefined) throw new RangeError(`type de photo inconnu : ${contentType}`)
    await requireUser(userId)
    await fileStore.attach({ ...photoOf(userId), filename: `photo.${extension}`, contentType, data, metadata: { analyzed: true } })
    return true
  }

  async isAttached({ userId }: { userId: number }): Promise<boolean> {
    await requireUser(userId)
    return (await fileStore.find(photoOf(userId))) !== null
  }

  /** purge tout de suite : le fichier disparaît du bucket avant la réponse. */
  async remove({ userId }: { userId: number }): Promise<boolean> {
    await requireUser(userId)
    return fileStore.purge(photoOf(userId))
  }

  /** Le fichier absent du stockage se lit comme une photo absente : l'écran montre les initiales, le journal le dit. */
  async read({ userId }: { userId: number }): Promise<StoredPhoto | null> {
    await requireUser(userId)
    try {
      const file = await fileStore.read(photoOf(userId))
      return file && { contentType: file.contentType ?? "", data: file.data }
    } catch (error) {
      if (!(error instanceof FileNotFoundError)) throw error
      log.error("account_photo_missing", { user_id: userId })
      return null
    }
  }
}

/** Orm::User.find : un compte absent lève. */
const requireUser = async (userId: number): Promise<void> => {
  await db().selectFrom("users").select("id").where("id", "=", userId).executeTakeFirstOrThrow()
}
