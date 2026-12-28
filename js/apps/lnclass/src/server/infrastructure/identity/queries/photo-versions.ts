import { db } from "@lnclass/db"

/** Les comptes et l'empreinte de leur photo : `left_joins(photo_attachment: :blob)` ; sans photo, les colonnes du blob sont nulles. */
export const usersWithPhoto = () =>
  db()
    .selectFrom("users")
    .leftJoin("active_storage_attachments", (join) =>
      join
        .onRef("active_storage_attachments.record_id", "=", "users.id")
        .on("active_storage_attachments.record_type", "=", "Orm::User")
        .on("active_storage_attachments.name", "=", "photo"),
    )
    .leftJoin("active_storage_blobs", "active_storage_blobs.id", "active_storage_attachments.blob_id")

export const PhotoVersions = {
  /** Colonne à lire après usersWithPhoto(). */
  CHECKSUM: "active_storage_blobs.checksum",

  /** Compte → version, des seuls comptes qui ont une photo, en une requête. */
  async for({ userIds }: { userIds: readonly number[] }): Promise<Map<number, string | null>> {
    if (userIds.length === 0) return new Map()
    const rows = await usersWithPhoto()
      .select(["users.id", PhotoVersions.CHECKSUM])
      .where("active_storage_blobs.id", "is not", null)
      .where("users.id", "in", userIds)
      .execute()
    return new Map(rows.map(({ id, checksum }) => [id, PhotoVersions.of(checksum)]))
  },

  /** L'empreinte MD5 d'Active Storage, en base64 : une nouvelle photo change l'adresse, donc le cache ne sert jamais l'ancienne. */
  of: (checksum: string | null): string | null => checksum?.replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_") ?? null,
} as const
