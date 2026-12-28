import { db, sql } from "@lnclass/db"
import { CommissionWeek } from "@lnclass/domain/billing/entities/commission-week"
import { Offer } from "@lnclass/domain/billing/entities/offer"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"

const PAST_WEEKS = 8

export type CashboxRelayPoint = { id: number; publicId: string; name: string; active: boolean }
export type CashboxRelayLine = {
  id: number
  publicId: string
  name: string
  issuedCount: number
  activatedCount: number
  cancelledCount: number
  inCirculation: number
  remittedXof: number
  dueXof: number
}
export type CashboxWeekLine = { name: string; activations: number; commissionXof: number }
export type CashboxWeek = { week: CommissionWeek; lines: CashboxWeekLine[]; totalActivations: number; totalXof: number }
export type CashboxSchoolLine = { id: number; name: string; subscriptions: number; commissionXof: number }
export type Cashbox = {
  relays: CashboxRelayLine[]
  lastWeek: CashboxWeek
  pastWeeks: CashboxWeek[]
  currentWeekActivations: number
  schools: CashboxSchoolLine[]
}

type CardTotals = { relay_point_id: number; issued: number; activated: number; cancelled: number; circulating: number; owed: number }
type WeekCount = { relay_point_id: number; starts_on: CalendarDate; count: number }

const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : Number(a.name > b.name))

/** La caisse de l'équipe : par point relais, commissions de la semaine, cumul par école. Requêtes agrégées, lues à la demande. */
export class CashboxQuery {
  async call({ at }: { at: Date }): Promise<Cashbox> {
    const relayPoints = await this.relayPoints()
    const relays = await relayLines(relayPoints)
    return { relays, ...(await commissionWeeks(at, relayPoints)), schools: await schoolLines() }
  }

  /** Les points relais, par nom : le choix du point relais d'un versement. */
  async relayPoints(): Promise<CashboxRelayPoint[]> {
    return db()
      .selectFrom("billing_relay_points")
      .orderBy("name")
      .orderBy("id")
      .select(["id", "public_id as publicId", "name", "active"])
      .execute()
  }
}

/** Dû : les cartes activées, moins les versements ; le plus gros dû d'abord. */
async function relayLines(relayPoints: readonly CashboxRelayPoint[]): Promise<CashboxRelayLine[]> {
  const { rows } = await sql<CardTotals>`
    SELECT relay_point_id, COUNT(*) AS issued, COUNT(*) FILTER (WHERE state = 'activated') AS activated,
           COUNT(*) FILTER (WHERE state = 'cancelled') AS cancelled, COUNT(*) FILTER (WHERE state = 'issued') AS circulating,
           COALESCE(SUM(price_xof) FILTER (WHERE state = 'activated'), 0) AS owed
    FROM billing_activation_cards GROUP BY relay_point_id`.execute(db())
  const cards = new Map(rows.map((row) => [row.relay_point_id, row]))
  const remittances = await db()
    .selectFrom("billing_remittances")
    .groupBy("relay_point_id")
    .select(({ fn }) => ["relay_point_id", fn.sum<number>("amount_xof").as("total")])
    .execute()
  const remitted = new Map(remittances.map((row) => [row.relay_point_id, row.total]))
  return relayPoints
    .map(({ id, publicId, name }) => {
      const totals = cards.get(id)
      const remittedXof = remitted.get(id) ?? 0
      return {
        id,
        publicId,
        name,
        issuedCount: totals?.issued ?? 0,
        activatedCount: totals?.activated ?? 0,
        cancelledCount: totals?.cancelled ?? 0,
        inCirculation: totals?.circulating ?? 0,
        remittedXof,
        dueXof: (totals?.owed ?? 0) - remittedXof,
      }
    })
    .sort((a, b) => b.dueXof - a.dueXof || byName(a, b))
}

async function schoolLines(): Promise<CashboxSchoolLine[]> {
  const { rows } = await sql<{ id: number; name: string; count: number }>`
    SELECT s.id, s.name, COUNT(*) AS count FROM billing_activation_cards k JOIN schools s ON s.id = k.school_id
    WHERE k.state = 'activated' AND k.price_xof > 0 GROUP BY s.id, s.name`.execute(db())
  return rows
    .map(({ id, name, count }) => ({ id, name, subscriptions: count, commissionXof: count * Offer.SCHOOL_COMMISSION_XOF }))
    .sort((a, b) => b.commissionXof - a.commissionXof || byName(a, b))
}

/**
 * Les activations payantes de la semaine en cours, de la dernière semaine terminée et des 8 précédentes : une seule requête groupée.
 * Le vendredi d'une activation : sa date moins les jours écoulés depuis le vendredi (Africa/Abidjan = UTC).
 */
async function commissionWeeks(
  at: Date,
  relayPoints: readonly CashboxRelayPoint[],
): Promise<Pick<Cashbox, "lastWeek" | "pastWeeks" | "currentWeekActivations">> {
  const names = new Map(relayPoints.map((relayPoint) => [relayPoint.id, relayPoint.name]))
  const last = CommissionWeek.previous({ at })
  const current = CommissionWeek.containing(at)
  const past = CommissionWeek.recent(PAST_WEEKS + 1, { at }).slice(1)
  const { rows: counts } = await sql<WeekCount>`
    SELECT relay_point_id, (activated_at::date - ((EXTRACT(DOW FROM activated_at)::int + 2) % 7)) AS starts_on, COUNT(*) AS count
    FROM billing_activation_cards
    WHERE state = 'activated' AND activated_at >= ${(past.at(-1) ?? last).startsAt} AND activated_at < ${current.endsAt} AND price_xof > 0
    GROUP BY 1, 2`.execute(db())

  const week = (chosen: CommissionWeek): CashboxWeek => {
    const lines = counts
      .filter((row) => row.starts_on === chosen.startsOn)
      .map((row) => {
        const name = names.get(row.relay_point_id)
        if (name === undefined) throw new Error(`point relais inconnu : ${row.relay_point_id}`)
        return { name, activations: row.count, commissionXof: chosen.commissionXof(row.count) }
      })
      .sort((a, b) => b.activations - a.activations || byName(a, b))
    const totalActivations = lines.reduce((sum, line) => sum + line.activations, 0)
    return { week: chosen, lines, totalActivations, totalXof: chosen.commissionXof(totalActivations) }
  }
  const currentWeekActivations = counts.reduce((sum, row) => (row.starts_on === current.startsOn ? sum + row.count : sum), 0)
  return { lastWeek: week(last), pastWeeks: past.map(week), currentWeekActivations }
}
