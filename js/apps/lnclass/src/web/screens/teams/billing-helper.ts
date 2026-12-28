import billing from "#i18n/generated/teams/billing_cashbox.ts"
import { l, numberWithDelimiter, scope } from "#i18n/index.ts"

const t = scope(billing, "teams.billing")

/** « 10 000 », espaces ordinaires. */
export const thousands = (amount: number): string => numberWithDelimiter(amount, { delimiter: " " })
/** « 10 000 F ». */
export const money = (amount: number): string => t(".money", { amount: thousands(amount) })

const day = (date: string): string => {
  const number = Number(date.slice(8, 10))
  return number === 1 ? t(".cashboxes.week.first_day") : String(number)
}
const month = (date: string): string => l(date, "%B")

/** « du 6 au 12 novembre » ; une semaine à cheval sur deux mois nomme les deux. */
export function billingWeekRange({ startsOn: from, endsOn: to }: { startsOn: string; endsOn: string }): string {
  const days = { from: day(from), to: day(to) }
  return month(from) === month(to)
    ? t(".cashboxes.week.same_month", { ...days, month: month(to) })
    : t(".cashboxes.week.two_months", { ...days, from_month: month(from), to_month: month(to) })
}
