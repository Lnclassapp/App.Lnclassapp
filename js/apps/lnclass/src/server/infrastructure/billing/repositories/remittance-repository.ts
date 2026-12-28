import { type BillingRemittancesTable, db } from "@lnclass/db"
import { Remittance } from "@lnclass/domain/billing/entities/remittance"
import type { RemittanceRepositoryPort } from "@lnclass/domain/billing/ports/remittance-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"

/** Versements des points relais : ajout seul, un versement ne se modifie ni ne se supprime (ADR-0126 §4.1). */
export class RemittanceRepository implements RemittanceRepositoryPort {
  async record(input: {
    relayPointId: number
    amountXof: number
    receivedAt: Date
    reference: string | null
    reason: string | null
    recordedById: number | null
  }): Promise<Result<Remittance>> {
    const known = await db().selectFrom("billing_relay_points").where("id", "=", input.relayPointId).select("id").executeTakeFirst()
    if (!known) return failure("invalid", { relay_point_id: ["blank"] })
    if (input.amountXof === 0) return failure("invalid", { amount_xof: ["other_than"] })

    const row = await db()
      .insertInto("billing_remittances")
      .values({
        public_id: newPublicId(),
        relay_point_id: input.relayPointId,
        amount_xof: input.amountXof,
        received_at: input.receivedAt,
        reference: input.reference,
        reason: input.reason,
        recorded_by_id: input.recordedById,
        created_at: new Date(),
      })
      .returningAll()
      .executeTakeFirstOrThrow()
    return success(toRemittance(row))
  }

  async forRelayPoint({ relayPointId }: { relayPointId: number }): Promise<Remittance[]> {
    const rows = await db()
      .selectFrom("billing_remittances")
      .where("relay_point_id", "=", relayPointId)
      .orderBy("received_at", "desc")
      .orderBy("id", "desc")
      .selectAll()
      .execute()
    return rows.map(toRemittance)
  }
}

const toRemittance = (row: Selectable<BillingRemittancesTable>): Remittance =>
  new Remittance({
    id: row.id,
    publicId: row.public_id,
    relayPointId: row.relay_point_id,
    amountXof: row.amount_xof,
    receivedAt: row.received_at,
    reference: row.reference,
    reason: row.reason,
    recordedById: row.recorded_by_id,
    createdAt: row.created_at,
  })
