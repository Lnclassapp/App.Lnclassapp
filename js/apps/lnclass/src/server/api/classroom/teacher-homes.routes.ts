import { TeacherGettingStarted } from "@lnclass/domain/classroom/entities/teacher-getting-started"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import { redirectToHome } from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { TeacherFollowUpsQuery } from "#server/infrastructure/classroom/queries/teacher-follow-ups-query.ts"
import { TeacherHomeQuery } from "#server/infrastructure/classroom/queries/teacher-home-query.ts"
import { TeacherGuidanceReadRepository } from "#server/infrastructure/classroom/repositories/teacher-guidance-read-repository.ts"
import { InboxQuery } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { HomeDestinationQuery } from "#server/infrastructure/identity/queries/home-destination-query.ts"
import { JoinRequestsQuery } from "#server/infrastructure/school/queries/join-requests-query.ts"
import { announcementCarousel } from "../communication/announcement-cards.ts"
import { colleagueInvite, inviteLink } from "./colleague-invitation.ts"
import { teacherScope } from "./teacher-scope.ts"

type Scope = ReturnType<typeof teacherScope>
const today = () => toCalendarDate(systemClock.now())

export default (router: Router): void => {
  router.get("/api/teachers", roles("teacher"), async (c) => {
    const { actor } = c.var
    if ((await new HomeDestinationQuery().call({ actor })) !== "teacher_home") return redirectToHome(c)

    const scope = teacherScope(actor)
    const home = await new TeacherHomeQuery().call(scope)
    const history = await new TeacherFollowUpsQuery().call(scope)
    const guidance = await readGuidance(scope)
    const announcements = await readAnnouncements(actor)
    const invite = await colleagueInvite(actor)
    return c.json<TeacherHomeModel>({
      on: today(),
      schoolLabel: home.schoolSigle ?? home.schoolName ?? "",
      materials: home.materials.map(({ name, slug }) => ({ name, slug })),
      classrooms: [...home.toFollow, ...home.others].map(({ publicId, name, levelName, activeStudentsCount }) => ({
        publicId,
        name,
        levelName,
        students: activeStudentsCount,
      })),
      courseLevels: home.courseLevels,
      ...guidance,
      history,
      announcements,
      invite: invite && { schoolName: invite.schoolName, link: inviteLink(c, invite.schoolToken) },
      // Seul un enseignant qui peut inviter peut se porter garant d'un collègue (ADR-0063).
      pendingColleagues: invite && (await readPendingColleagues(scope)),
    })
  })
}

/** La liste du jour et la liste de démarrage : une lecture en échec est signalée et ne retire que sa section. */
async function readGuidance(scope: Scope): Promise<Pick<TeacherHomeModel, "gettingStarted" | "today">> {
  const guidance = new TeacherGuidanceReadRepository()
  const dated = { ...scope, today: today() }
  const facts = await orReport("teacher_home_getting_started", () => guidance.gettingStarted(dated))
  return {
    gettingStarted:
      facts && TeacherGettingStarted.isVisible(facts)
        ? { steps: TeacherGettingStarted.steps(facts), firstClassroomPublicId: facts.firstClassroomPublicId }
        : null,
    today: await orReport("teacher_home_today", () => guidance.today(dated)),
  }
}

async function orReport<T>(screen: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch (error) {
    errorReporter.report(error, { handled: true, severity: "error", context: { screen } })
    return null
  }
}

async function readAnnouncements(actor: Actor): Promise<TeacherHomeModel["announcements"]> {
  const reader = await new ReadableMessages().readerFor({ actor })
  const { cards, anyReadable } = announcementCarousel(await new InboxQuery().carousel({ reader, now: systemClock.now() }), actor)
  // Une bannière sans signature (UDR-0173 §3) : le nom de l'auteur ne part pas.
  return { cards: cards.map((card) => ({ ...card, lastName: null })), anyReadable }
}

async function readPendingColleagues(scope: Scope): Promise<TeacherHomeModel["pendingColleagues"]> {
  const pending = await new JoinRequestsQuery().forColleague(scope)
  return (
    pending && {
      schoolName: pending.schoolName,
      requests: pending.requests.map(({ publicId, name, materials, createdAt }) => ({
        publicId,
        name,
        materials: materials.map(({ name, category }) => ({ name, category })),
        requestedOn: toCalendarDate(createdAt),
      })),
    }
  )
}
