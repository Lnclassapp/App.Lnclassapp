import { Offer } from "@lnclass/domain/billing/entities/offer"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { offlineKeyFor } from "@lnclass/rails-compat"
import { config, keys } from "#server/config.ts"
import { isOutdatedBrowser, lnclassApp, userAgent } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { hasFirstExercisePrompt, isCacheClearingAsked } from "#server/http/visit-session.ts"
import { PrivateStudyRoomsQuery } from "#server/infrastructure/classroom/queries/private-study-rooms-query.ts"
import { StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import { PublishedArticlesQuery } from "#server/infrastructure/communication/queries/published-articles-query.ts"
import { ShellUserQuery } from "#server/infrastructure/identity/queries/shell-user-query.ts"
import { TeacherSchoolsQuery } from "#server/infrastructure/school/queries/teacher-schools-query.ts"
import type { PublicPage, ShellModel, ShellUser, TeacherSchool } from "#web/lib/shell.ts"
import { accountPhotoUrl } from "../identity/account-photo-url.ts"

/** PagesController::PAGES, toutes en ligne. */
const PUBLIC_PAGES: PublicPage[] = ["mission", "privacy", "terms", "sales_terms"]

async function shellUser(actor: Actor): Promise<ShellUser | null> {
  const row = await new ShellUserQuery().call({ userId: actor.userId, currentSchoolId: actor.schoolId })
  if (!row) return null
  const { gender, classroom, material, school, sigle, materialNames } = row.about
  return {
    name: row.name,
    role: actor.role,
    detail: row.detail,
    avatarUrl: accountPhotoUrl(row.publicId, row.photoVersion),
    publicId: row.publicId,
    about: { gender: gender === "male" || gender === "female" ? gender : null, classroom, material, school, sigle, materialNames },
  }
}

/** Les établissements de l'enseignant ; vide pour tout autre compte. */
async function teacherSchools(actor: Actor): Promise<TeacherSchool[]> {
  if (!actor.isTeacher) return []
  const rows = await new TeacherSchoolsQuery().call({ teacherId: actor.userId, currentSchoolId: actor.schoolId })
  return rows.map(({ publicId, name, sigle, current }) => ({ publicId, name, sigle, current }))
}

/** study_room_enabled? : une classe du pilote, ou une salle privée. */
async function hasStudyRoom(actor: Actor): Promise<boolean> {
  if (await new StudyRoomPilotQuery().call({ actor }).limit(1).executeTakeFirst()) return true
  return (await new PrivateStudyRoomsQuery().call({ actor }).limit(1).executeTakeFirst()) !== undefined
}

export default (router: Router): void => {
  // Un compte de l'équipe sans second facteur vérifié n'a pas d'acteur : le cadre est celui d'un visiteur.
  router.get("/api/shell", open(), async (c) => {
    const { actor } = c.var
    const agent = userAgent(c)
    const { whatsapp, phone, hours, whatsappReply } = config().support
    const endsOn = Offer.BETA_ENDS_ON
    return c.json<ShellModel>({
      user: actor && (await shellUser(actor)),
      teacherSchools: actor ? await teacherSchools(actor) : [],
      studyRoom: actor !== null && (await hasStudyRoom(actor)),
      crm: new ManageCrmPolicy().call({ actor }).ok,
      billingBeta: endsOn === null || toCalendarDate(new Date()) < endsOn,
      firstExercisePrompt: hasFirstExercisePrompt(c),
      offlineKey: actor && offlineKeyFor(keys(), actor.userId),
      support: {
        whatsapp: whatsapp || null,
        phone: phone || null,
        hours: hours || null,
        whatsappReply: whatsappReply || null,
      },
      blog: await new PublishedArticlesQuery().isAny(),
      publicPages: PUBLIC_PAGES,
      app: lnclassApp(agent),
      outdatedBrowser: isOutdatedBrowser(agent),
      clearCache: isCacheClearingAsked(c),
    })
  })
}
