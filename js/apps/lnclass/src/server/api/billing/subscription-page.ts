import type { SubscriptionModel } from "#contracts/billing/subscriptions.ts"
import { l } from "#i18n/server.ts"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { RelayPointRepository } from "#server/infrastructure/billing/repositories/relay-point-repository.ts"

/** Mon abonnement : l'accès de l'élève et, sauf abonné, les points relais actifs de son école. Relu aussi après un code refusé. */
export async function subscriptionPage(studentId: number): Promise<SubscriptionModel> {
  const { status, daysLeft, subscribedUntil } = await new StudentAccessQuery().call({ studentId, at: new Date() })
  const access = { status, daysLeft, subscribedUntil }
  if (status === "subscribed") return { access, relayPoints: [] }

  const repository = new RelayPointRepository()
  const schoolId = await repository.schoolIdOfStudent({ studentId })
  const relayPoints = schoolId === null ? [] : await repository.forSchool({ schoolId })
  return {
    access,
    relayPoints: relayPoints.map(({ name, location, phone }) => ({ name: name ?? "", location: location ?? "", phone: phone ?? "" })),
  }
}

/** « 31 juillet 2027 » ; une date absente s'écrit vide. */
export const subscriptionDate = (date: unknown): string => (typeof date === "string" ? l(date, "long").trim().replace(/\s+/g, " ") : "")
