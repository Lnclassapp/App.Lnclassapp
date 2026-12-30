import { SchoolInviteJoinInput } from "@lnclass/domain/school/dtos/school-invite-join-input"
import type { TeacherSchoolJoinModel } from "#contracts/school/teacher-school-joins.ts"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo } from "#server/http/responses.ts"
import { InviteJoinQuery, type InviteJoinQueryRow, type InviteJoinState } from "#server/infrastructure/school/queries/invite-join-query.ts"
import { joinSchool } from "../identity/joins-school.ts"

const ADDRESS = "/api/teachers/schools/join/:token"
/** Ouvrir et confirmer comptent ensemble ; au-delà, rien n'est cherché. */
const limit = rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "school/teacher_school_joins" })
/** Les refus de l'envoi, dits par l'écran de l'état correspondant. */
const STATES = new Map<unknown, InviteJoinState>([
  ["already_attached", "already"],
  ["schools_limit", "limit"],
])

function pageOf(token: string, state: InviteJoinState, row: InviteJoinQueryRow): TeacherSchoolJoinModel {
  const { schoolPublicId, schoolName, drenaName, channel, inviter } = row
  const base = { token, errors: {} }
  if (state === "limit" || state === "sponsor") return { ...base, stage: state }
  if (state === "already" && schoolName && schoolPublicId) return { ...base, stage: state, schoolName, schoolPublicId }
  if (state === "confirm" && schoolName && drenaName && channel) return { ...base, stage: state, schoolName, drenaName, inviter, channel }
  return { ...base, stage: "invalid" }
}

/** Le lien /i/<jeton> ouvert connecté : rien n'est rattaché à l'ouverture, seulement au clic de l'enseignant. */
export default (router: Router): void => {
  router.get(ADDRESS, roles("teacher"), limit, async (c) => {
    const token = c.req.param("token")
    const row = await new InviteJoinQuery().call({ token, teacherId: c.var.actor.userId })
    return c.json(pageOf(token, row.state, row))
  })

  router.post(ADDRESS, roles("teacher"), limit, async (c) => {
    const { actor, session } = c.var
    const token = c.req.param("token")
    const result = await joinSchool().call({ actor, dto: new SchoolInviteJoinInput({ token }), sessionId: session.id })
    if (result.ok)
      return redirectTo(c, "/teachers/classrooms", { notice: t("school.teacher_schools.create.joined", { school: result.value.name }) })
    const row = await new InviteJoinQuery().call({ token, teacherId: actor.userId })
    return c.json(pageOf(token, STATES.get(result.errors.base?.[0]) ?? "invalid", row), 422)
  })
}
