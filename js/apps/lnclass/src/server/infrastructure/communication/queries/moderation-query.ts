import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { clampPage, type PageParam } from "#server/infrastructure/catalog/queries/course-catalog-query.ts"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"
import { InboxQuery, type MessageCard } from "./inbox-query.ts"
import { lastDayOf, type MessageScope, ReadableMessages } from "./readable-messages.ts"

/**
 * card : la carte de « Reçues » ; schoolName : null pour une annonce nationale ; at : la date de publication, faite ou programmée ;
 * lastDay : le dernier jour d'affichage (la veille de ends_at).
 */
export type ModerationQueryRow = { card: MessageCard; schoolName: string | null; status: string; at: Date; lastDay: CalendarDate }
export type ModerationPage = { rows: ModerationQueryRow[]; page: number; pages: number }

const PER_PAGE = 20
/** « Terminée » se déduit de la date de fin (ADR-0078 §4.1). */
const LIVE = ["scheduled", "published"]
const SEARCHED = ["schools.name", "schools.sigle"]

/**
 * Ce que WithdrawPolicy laisse retirer, en cours : l'équipe, toute annonce d'un autre auteur ; la direction, celles des
 * enseignants de son établissement. Un autre rôle n'a rien à retirer.
 */
function moderated(actor: Actor, q: string | null, now: Date): MessageScope {
  const live = ReadableMessages.messages()
    .where("messages.status", "in", LIVE)
    .where("messages.ends_at", ">", now)
    .where("messages.author_id", "!=", actor.userId)
  if (actor.isTeam) return searched(live, q)
  if (!actor.isSchoolAdmin) return live.where((eb) => eb.lit(false))
  return live
    .where("messages.school_id", actor.schoolId === null ? "is" : "=", actor.schoolId)
    .where("messages.author_id", "in", (eb) => eb.selectFrom("users").where("role", "=", "teacher").select("id"))
}

/** Les annonces d'un établissement dont le nom ou le sigle contient q ; sans q, toutes, nationales comprises. */
function searched(scope: MessageScope, q: string | null): MessageScope {
  const condition = TextSearch.condition(q, { columns: SEARCHED })
  return condition ? scope.where("messages.school_id", "in", (eb) => eb.selectFrom("schools").where(condition).select("schools.id")) : scope
}

/** « Toutes » (équipe, filtre par établissement) et « Enseignants » (direction) : les annonces en cours qu'on peut retirer. */
export class ModerationQuery {
  static readonly PER_PAGE = PER_PAGE
  readonly #inbox: InboxQuery

  constructor({ inbox = new InboxQuery() }: { inbox?: InboxQuery } = {}) {
    this.#inbox = inbox
  }

  /** q : nom ou sigle d'établissement, lu pour l'équipe seulement. */
  async page({ actor, q, page: asked, now }: { actor: Actor; q: string | null; page: PageParam; now: Date }): Promise<ModerationPage> {
    const scope = moderated(actor, q, now)
    const { count } = await scope.select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(asked, count, PER_PAGE)
    const records = scope
      .orderBy("messages.published_at", "desc")
      .orderBy("messages.id", "desc")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
    const details = await records
      .leftJoin("schools", "schools.id", "messages.school_id")
      .select((eb) => [
        "messages.public_id as publicId",
        "schools.name as schoolName",
        "messages.status",
        eb.ref("messages.published_at").$notNull().as("at"),
        eb.ref("messages.ends_at").$notNull().as("endsAt"),
      ])
      .execute()
    const cards = new Map((await this.#inbox.cards(records)).map((card) => [card.publicId, card]))
    return {
      rows: details.flatMap(({ publicId, schoolName, status, at, endsAt }) => {
        const card = cards.get(publicId)
        return card ? [{ card, schoolName, status, at, lastDay: lastDayOf(endsAt) }] : []
      }),
      page,
      pages,
    }
  }
}
