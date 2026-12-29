import type { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import { ReadOwnLevelPolicy } from "@lnclass/domain/catalog/policies/read-own-level-policy"
import { ReadOwnMaterialPolicy } from "@lnclass/domain/catalog/policies/read-own-material-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { AppContext } from "#server/http/env.ts"
import { notFound } from "#server/http/responses.ts"
import { type CourseLevelKey, CourseLevelQuery } from "#server/infrastructure/catalog/queries/course-level-query.ts"
import { CourseMaterialQuery } from "#server/infrastructure/catalog/queries/course-material-query.ts"
import { StudentAudienceQuery } from "#server/infrastructure/catalog/queries/student-audience-query.ts"
import { TeacherAudienceQuery, type TeacherAudienceScope } from "#server/infrastructure/catalog/queries/teacher-audience-query.ts"

/** Les niveaux de l'élève pour l'année. */
export const studentAudience = ({ userId }: Actor): Promise<LevelAudience> => new StudentAudienceQuery().call({ studentId: userId })
/** Les matières et les niveaux de l'enseignant dans son établissement courant. */
export const teacherScope = ({ userId, schoolId }: Actor): Promise<TeacherAudienceScope> =>
  new TeacherAudienceQuery().call({ teacherId: userId, schoolId })

/** Un élève ne lit que les cours de son niveau : 404 sinon, null s'il peut lire (et pour tout autre rôle). */
export async function refuseOutOfLevel(c: AppContext, content: CourseLevelKey): Promise<Response | null> {
  const { actor } = c.var
  if (!actor?.isStudent) return null
  const courseLevel = await new CourseLevelQuery().call(content)
  if (!courseLevel) return notFound(c)
  const allowed = new ReadOwnLevelPolicy().call({ actor, audience: await studentAudience(actor), courseLevel })
  return allowed.ok ? null : notFound(c)
}

/** Un enseignant ne lit une leçon par son adresse que dans ses matières : 404 sinon, null s'il peut lire (et pour tout autre rôle). */
export async function refuseOutOfMaterial(
  c: AppContext,
  content: Pick<CourseLevelKey, "courseSlug" | "courseId">,
): Promise<Response | null> {
  const { actor } = c.var
  if (!actor?.isTeacher) return null
  const { materials } = await teacherScope(actor)
  const materialSlug = await new CourseMaterialQuery().call(content)
  const allowed = new ReadOwnMaterialPolicy().call({ actor, ownMaterialSlugs: materials.map(({ slug }) => slug), materialSlug })
  return allowed.ok ? null : notFound(c)
}
