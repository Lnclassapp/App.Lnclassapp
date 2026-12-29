import type { SchoolUsage } from "@lnclass/domain/crm/entities/school-usage"
import { SchoolUsageQuery } from "#server/infrastructure/crm/queries/school-usage-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

export const findSchool = (publicId: string) => new SchoolRepository().findByPublicId({ publicId })

export async function usageOf(schoolId: number): Promise<SchoolUsage> {
  const usage = (await new SchoolUsageQuery().call({ schoolIds: [schoolId] })).get(schoolId)
  if (!usage) throw new Error(`usage absent pour l'école ${schoolId}`)
  return usage
}
