import { db } from "@lnclass/db"
import type { PushDataEraserPort } from "@lnclass/domain/communication/ports/push-data-eraser-port"

/** Anonymisation d'un compte (ADR-0036) : aucune ligne de notification ne lui survit. */
export class PushDataEraser implements PushDataEraserPort {
  async eraseFor({ userId }: { userId: number }): Promise<true> {
    for (const table of ["push_subscriptions", "push_preferences", "push_deliveries", "push_approval_recipients"] as const)
      await db().deleteFrom(table).where("user_id", "=", userId).execute()
    return true
  }
}
