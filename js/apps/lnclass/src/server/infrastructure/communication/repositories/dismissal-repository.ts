import { db } from "@lnclass/db"
import type { DismissalRepositoryPort } from "@lnclass/domain/communication/ports/dismissal-repository-port"

/** Un rejet est une ligne (annonce, compte) : l'annonce masquée l'est sur tous les appareils. */
export class DismissalRepository implements DismissalRepositoryPort {
  /** ON CONFLICT DO NOTHING : un double clic ou deux appareils ne lèvent rien, le premier rejet reste. */
  async dismiss({ messageId, userId, at }: { messageId: number; userId: number; at: Date }): Promise<true> {
    await db()
      .insertInto("message_dismissals")
      .values({ message_id: messageId, user_id: userId, dismissed_at: at })
      .onConflict((conflict) => conflict.columns(["message_id", "user_id"]).doNothing())
      .execute()
    return true
  }

  async restore({ messageId, userId }: { messageId: number; userId: number }): Promise<boolean> {
    const { numDeletedRows } = await db()
      .deleteFrom("message_dismissals")
      .where("message_id", "=", messageId)
      .where("user_id", "=", userId)
      .executeTakeFirstOrThrow()
    return numDeletedRows > 0n
  }
}
