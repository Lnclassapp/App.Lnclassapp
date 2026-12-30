import { db } from "@lnclass/db"
import { RevisionShortPath } from "@lnclass/domain/catalog/entities/revision-short-path"

/** La dernière route (lnclass.com/<adresse>) ne répond que pour une campagne publiée : une campagne en préparation ou fermée donne
 * la même page introuvable qu'un chemin inconnu. */
export class RevisionShortPathConstraint {
  async matches({ shortPath }: { shortPath: string | null }): Promise<boolean> {
    const path = RevisionShortPath.normalize(shortPath)
    if (!RevisionShortPath.FORMAT.test(path)) return false
    const campaign = await db()
      .selectFrom("revision_campaigns")
      .where("short_path", "=", path)
      .where("status", "=", "active")
      .select("id")
      .executeTakeFirst()
    return campaign !== undefined
  }
}
