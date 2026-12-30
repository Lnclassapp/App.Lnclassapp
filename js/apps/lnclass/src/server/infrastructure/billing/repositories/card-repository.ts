import { type BillingActivationCardsTable, db, isUniqueViolation, transaction } from "@lnclass/db"
import { ActivationCard } from "@lnclass/domain/billing/entities/activation-card"
import { ActivationCode } from "@lnclass/domain/billing/entities/activation-code"
import { CardBatch } from "@lnclass/domain/billing/entities/card-batch"
import type { CardRepositoryPort } from "@lnclass/domain/billing/ports/card-repository-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { type Failure, failure, type Result, success } from "@lnclass/domain/shared/result"
import type { AttributeCipher } from "@lnclass/rails-compat"
import type { Selectable } from "kysely"

type CardRow = Selectable<BillingActivationCardsTable>
type BatchRow = { id: number; relay_point_id: number; unit_price_xof: number; valid_until: CalendarDate }

const CODE_ATTEMPTS = 5
const CODE_INDEX = "index_billing_activation_cards_on_code"

/** Lots et cartes d'activation. Le code est chiffré de façon déterministe : recherche par égalité, jamais lisible en base (ADR-0031). */
export class CardRepository implements CardRepositoryPort {
  readonly #codes: AttributeCipher

  /** codes : activeRecordEncryption(secrets).deterministic */
  constructor({ codes }: { codes: AttributeCipher }) {
    this.#codes = codes
  }

  createBatch(input: {
    relayPointId: number
    quantity: number
    unitPriceXof: number
    validUntil: CalendarDate
    createdById: number | null
    at: Date
  }): Promise<CardBatch> {
    return transaction(
      async () => {
        const batch = await db()
          .insertInto("billing_card_batches")
          .values({
            public_id: newPublicId(),
            relay_point_id: input.relayPointId,
            quantity: input.quantity,
            unit_price_xof: input.unitPriceXof,
            valid_until: input.validUntil,
            created_by_id: input.createdById,
            created_at: input.at,
          })
          .returningAll()
          .executeTakeFirstOrThrow()
        const cards: ActivationCard[] = []
        for (let index = 0; index < input.quantity; index++) cards.push(this.#toCard(await this.#issueCard(batch)))
        return new CardBatch({
          id: batch.id,
          publicId: batch.public_id,
          relayPointId: batch.relay_point_id,
          quantity: batch.quantity,
          unitPriceXof: batch.unit_price_xof,
          validUntil: batch.valid_until,
          createdById: batch.created_by_id,
          createdAt: batch.created_at,
          cards,
        })
      },
      { requiresNew: true },
    )
  }

  async cardsOfBatch({ batchPublicId }: { batchPublicId: string }): Promise<ActivationCard[]> {
    const rows = await db()
      .selectFrom("billing_activation_cards as card")
      .innerJoin("billing_card_batches as batch", "batch.id", "card.batch_id")
      .where("batch.public_id", "=", batchPublicId)
      .orderBy("card.serial")
      .selectAll("card")
      .execute()
    return rows.map((row) => this.#toCard(row))
  }

  async lockByCode({ code }: { code: string }): Promise<ActivationCard | null> {
    const row = await db()
      .selectFrom("billing_activation_cards")
      .where("code", "=", this.#codes.encrypt(code))
      .selectAll()
      .forUpdate()
      .executeTakeFirst()
    return row ? this.#toCard(row) : null
  }

  async activate(input: { cardId: number; studentId: number; schoolId: number | null; at: Date }): Promise<Result<ActivationCard>> {
    const { studentId } = input
    const refusal = activationRefusal(await lock(input.cardId))
    if (refusal) return refusal
    try {
      const activated = { state: "activated", student_id: studentId, school_id: input.schoolId, activated_at: input.at }
      return success(this.#toCard(await transaction(() => update(input.cardId, activated), { requiresNew: true })))
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      // L'index unique « un élève, une année » a parlé : la carte reste remise, et l'élève lit jusqu'à quand il est déjà abonné.
      const until = await this.subscribedUntil({ studentId })
      return failure("conflict", { base: ["already_subscribed"], subscribed_until: until === null ? [] : [until] })
    }
  }

  async subscribedUntil({ studentId }: { studentId: number }): Promise<CalendarDate | null> {
    const { until } = await db()
      .selectFrom("billing_activation_cards")
      .where("student_id", "=", studentId)
      .where("state", "=", "activated")
      .select(({ fn }) => fn.max("valid_until").as("until"))
      .executeTakeFirstOrThrow()
    return until
  }

  async findBySerial({ serial }: { serial: number }): Promise<ActivationCard | null> {
    const row = await db().selectFrom("billing_activation_cards").where("serial", "=", serial).selectAll().executeTakeFirst()
    return row ? this.#toCard(row) : null
  }

  async cancel(input: { cardId: number; byId: number; reason: string; at: Date }): Promise<Result<ActivationCard>> {
    const { state } = await lock(input.cardId)
    if (state === "activated") return failure("conflict", { base: ["card_activated"] })
    if (state === "cancelled") return failure("conflict", { base: ["card_cancelled"] })
    const cancelled = { state: "cancelled", cancelled_by_id: input.byId, cancel_reason: input.reason, cancelled_at: input.at }
    return success(this.#toCard(await update(input.cardId, cancelled)))
  }

  /** Un code déjà pris : on en tire un autre, dans un savepoint pour ne pas casser le lot. Toute autre erreur, ou la 5e collision, remonte. */
  async #issueCard(batch: BatchRow): Promise<CardRow> {
    for (let attempt = 1; ; attempt++) {
      const card = {
        public_id: newPublicId(),
        batch_id: batch.id,
        relay_point_id: batch.relay_point_id,
        price_xof: batch.unit_price_xof,
        valid_until: batch.valid_until,
        code: this.#codes.encrypt(ActivationCode.generate()),
      }
      try {
        const insert = () => db().insertInto("billing_activation_cards").values(card).returningAll().executeTakeFirstOrThrow()
        return await transaction(insert, { requiresNew: true })
      } catch (error) {
        const collision = isUniqueViolation(error) && error.constraint === CODE_INDEX
        if (!collision || attempt >= CODE_ATTEMPTS) throw error
      }
    }
  }

  #toCard(row: CardRow): ActivationCard {
    const code = this.#codes.decrypt(row.code)
    if (code === null) throw new Error(`code illisible, carte ${row.public_id}`)
    return new ActivationCard({
      id: row.id,
      publicId: row.public_id,
      batchId: row.batch_id,
      relayPointId: row.relay_point_id,
      serial: row.serial,
      code,
      priceXof: row.price_xof,
      validUntil: row.valid_until,
      state: row.state as ActivationCard["state"], // un CHECK de la base borne la colonne
      studentId: row.student_id,
      schoolId: row.school_id,
      activatedAt: row.activated_at,
      cancelledAt: row.cancelled_at,
      cancelledById: row.cancelled_by_id,
      cancelReason: row.cancel_reason,
    })
  }
}

const lock = (id: number) =>
  db().selectFrom("billing_activation_cards").where("id", "=", id).select("state").forUpdate().executeTakeFirstOrThrow()

const update = (id: number, values: Partial<CardRow>): Promise<CardRow> =>
  db().updateTable("billing_activation_cards").set(values).where("id", "=", id).returningAll().executeTakeFirstOrThrow()

const activationRefusal = ({ state }: { state: string }): Failure | null => {
  if (state === "activated") return failure("conflict", { base: ["card_used"] })
  if (state === "cancelled") return failure("invalid", { base: ["card_cancelled"] })
  return null
}
