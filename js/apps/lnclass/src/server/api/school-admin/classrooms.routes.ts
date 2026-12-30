import { JoinCode } from "@lnclass/domain/classroom/entities/join-code"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { Staff } from "@lnclass/domain/school/entities/staff"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { squish } from "@lnclass/domain/shared/natural-key"
import {
  type AlertModel,
  type ArrivalModel,
  type DirectionClassroomModel,
  DirectionClassroomQueryParams,
  type DirectionClassroomsModel,
  type DirectionHomeModel,
  type NudgeModel,
} from "#contracts/school-admin/classrooms.ts"
import { joinUrl } from "#server/api/classroom/classroom-link.ts"
import { announcementCarousel } from "#server/api/communication/announcement-cards.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { ClassroomGapsQuery } from "#server/infrastructure/assessment/queries/classroom-gaps-query.ts"
import { ClassroomOverviewQuery } from "#server/infrastructure/classroom/queries/classroom-overview-query.ts"
import { InboxQuery } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { type DirectionHome, DirectionHomeQuery } from "#server/infrastructure/school/queries/direction-home-query.ts"
import { SchoolStaffQuery } from "#server/infrastructure/school/queries/school-staff-query.ts"
import { type StudentWorkMember, StudentWorkQuery } from "#server/infrastructure/school/queries/student-work-query.ts"
import { TextSearch } from "#server/infrastructure/shared/text-search.ts"
import { ownSchool } from "./base.ts"

const DAY_MS = 86_400_000

export default (router: Router): void => {
  router.get("/api/school-admin/classrooms", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    return c.json({
      home: await readHome(schoolId),
      arrivals: await readArrivals(schoolId, actor),
      announcements: await readAnnouncements(actor),
    } satisfies DirectionClassroomsModel)
  })

  // La classe n'est lue que dans l'établissement de la direction, et active : le lien et le retrait y sont permis (UDR-0081 §3.6),
  // leurs routes le vérifient de nouveau.
  router.get("/api/school-admin/classrooms/:public_id", roles("school_admin"), ownSchool, async (c) => {
    const detail = await new StudentWorkQuery().classroom({ schoolId: c.var.schoolId, publicId: c.req.param("public_id") })
    if (detail === null) return notFound(c)

    const { classroom, link, members, newStudentsCount } = detail
    const { publicId, name, levelName, levelSlug, studentsCount, assignmentsCount, submittedCount, medals } = classroom
    const search = squish(readQuery(c, DirectionClassroomQueryParams).q)
    return c.json({
      publicId,
      name,
      levelName,
      levelSlug,
      studentsCount,
      assignmentsCount,
      submittedCount,
      medals: medals ?? {},
      newStudentsCount,
      link: { publicId, name, joinUrl: joinUrl(c, link.linkToken), joinCode: JoinCode.display(link.joinCode) },
      gaps: await readGaps(publicId),
      search,
      students: matching(members, search).map((member) => ({
        publicId: member.publicId,
        displayName: member.displayName,
        newcomer: member.newcomer,
        joinedVia: member.joinedVia,
        submittedCount: member.work.submittedCount,
        medals: member.work.medals,
      })),
    } satisfies DirectionClassroomModel)
  })
}

/** Une lecture qui échoue est signalée, et la page dit son erreur ; l'arrivée d'une direction et la recherche d'élève restent là. */
async function readHome(schoolId: number): Promise<DirectionHomeModel | null> {
  try {
    return homeModel(await new DirectionHomeQuery().call({ schoolId }))
  } catch (error) {
    errorReporter.report(error, { handled: true, severity: "error", context: { school_id: schoolId } })
    return null
  }
}

const homeModel = ({ schoolName, window, adoption, figures, levels, alerts }: DirectionHome): DirectionHomeModel => ({
  schoolName: schoolName ?? "",
  from: window.current.from,
  to: window.current.to,
  adoption: { total: adoption.total, adopted: adoption.adopted, nudges: adoption.nudges.map(nudgeModel) },
  figures,
  levels: levels.map(({ slug, name, submitted, expected, weakest }) => ({ slug, name, submitted, expected, weakest })),
  alerts: alerts.map(
    ({ kind, names, others, count, lead }): AlertModel => ({
      kind,
      names: [...names],
      others,
      count,
      lead: lead && { publicId: lead.publicId, levelSlug: lead.levelSlug },
    }),
  ),
})

/** Ni la date d'inscription ni celle du dernier devoir : la carte ne dit que l'écart. */
const nudgeModel = (nudge: DirectionHome["adoption"]["nudges"][number]): NudgeModel => {
  const { publicId, firstName, name, material, classroomsCount } = nudge.teacher
  const teacher = { publicId, firstName, name, material }
  return nudge.kind === "inactive"
    ? { kind: nudge.kind, teacher: { ...teacher, classroomsCount }, gap: nudge.gap }
    : { kind: nudge.kind, teacher }
}

/** Les directions arrivées depuis moins de 7 jours, sauf soi (UDR-0070 §3.3). */
async function readArrivals(schoolId: number, actor: Actor): Promise<ArrivalModel[]> {
  const since = new Date(systemClock.now().getTime() - Staff.NEWCOMER_DAYS * DAY_MS)
  const arrivals = await new SchoolStaffQuery().recentArrivals({ schoolId, since, exceptUserId: actor.userId })
  return arrivals.map(({ name, joinedVia, joinedAt }) => ({ name, joinedVia, joinedOn: toCalendarDate(joinedAt) }))
}

async function readAnnouncements(actor: Actor): Promise<DirectionClassroomsModel["announcements"]> {
  const reader = await new ReadableMessages().readerFor({ actor })
  return announcementCarousel(await new InboxQuery().carousel({ reader, now: systemClock.now() }), actor)
}

/** Les fiches à revoir des cours que la classe affiche, toutes matières ; l'accès de la direction est déjà jugé : showRoster vrai. */
async function readGaps(classroomPublicId: string): Promise<DirectionClassroomModel["gaps"]> {
  const overview = await new ClassroomOverviewQuery().call({ publicId: classroomPublicId, showRoster: false })
  const courseSlugs = overview?.courses.map(({ slug }) => slug) ?? []
  return (await new ClassroomGapsQuery().summary({ classroomPublicId, showRoster: true, courseSlugs })) ?? []
}

/** Sans casse ni accents, sur les élèves déjà lus. */
function matching(members: readonly StudentWorkMember[], search: string): readonly StudentWorkMember[] {
  const term = TextSearch.normalize(search)
  return term === "" ? members : members.filter(({ displayName }) => TextSearch.normalize(displayName).includes(term))
}
