import { db } from "@lnclass/db"
import { DeletionRequest, type DeletionRequestStage } from "@lnclass/domain/identity/entities/deletion-request"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

/** L'échéance se lit à l'affichage, jamais stockée. */
class Deadline {
  readonly requestedOn: CalendarDate

  constructor(requestedOn: CalendarDate) {
    this.requestedOn = requestedOn
  }

  get dueOn(): CalendarDate {
    return DeletionRequest.dueOn(this.requestedOn)
  }

  stage(today: CalendarDate): DeletionRequestStage {
    return DeletionRequest.stage({ requestedOn: this.requestedOn, today })
  }
}

/** Une ligne mène à la fiche du compte, retrouvée par son numéro (la recherche de l'équipe n'a pas d'autre clé). */
export class PendingDeletionRequestsQueryRow extends Deadline {
  readonly publicId: string
  readonly displayName: string
  readonly contact: string | null

  constructor(fields: { publicId: string; displayName: string; contact: string | null; requestedOn: CalendarDate }) {
    super(fields.requestedOn)
    this.publicId = fields.publicId
    this.displayName = fields.displayName
    this.contact = fields.contact
  }
}

/** requestedOn : la plus ancienne réception, donc la plus proche échéance. */
export class PendingDeletionRequestsQuerySummary extends Deadline {
  readonly count: number

  constructor(fields: { count: number; requestedOn: CalendarDate }) {
    super(fields.requestedOn)
    this.count = fields.count
  }
}

const pending = () => db().selectFrom("account_deletion_requests as request").where("request.status", "=", DeletionRequest.PENDING)

export class PendingDeletionRequestsQuery {
  static readonly PENDING = DeletionRequest.PENDING

  /** L'échéance est la réception + 30 jours : trier par réception, c'est trier par échéance, la plus proche d'abord. */
  async call(): Promise<PendingDeletionRequestsQueryRow[]> {
    const rows = await pending()
      .innerJoin("users", "users.id", "request.user_id")
      .orderBy("request.requested_on")
      .orderBy("request.id")
      .select(["users.public_id", "users.first_name", "users.last_name", "users.contact", "request.requested_on"])
      .execute()
    return rows.map(
      (row) =>
        new PendingDeletionRequestsQueryRow({
          publicId: row.public_id,
          displayName: `${row.first_name} ${row.last_name}`,
          contact: row.contact,
          requestedOn: row.requested_on,
        }),
    )
  }

  /** null : aucune demande en attente, donc aucune carte. */
  async summary(): Promise<PendingDeletionRequestsQuerySummary | null> {
    const { count, requestedOn } = await pending()
      .select((eb) => [eb.fn.countAll<number>().as("count"), eb.fn.min<CalendarDate | null>("request.requested_on").as("requestedOn")])
      .executeTakeFirstOrThrow()
    return requestedOn === null ? null : new PendingDeletionRequestsQuerySummary({ count, requestedOn })
  }
}
