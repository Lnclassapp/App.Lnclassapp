import { ReadCockpitPolicy } from "@lnclass/domain/analytics/policies/read-cockpit-policy"
import { RecordInterviewStep } from "@lnclass/domain/analytics/use-cases/record-interview-step"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type InterviewConflict, UserInterviewInput } from "#contracts/teams/cockpit/user-interviews.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo, sendErrors } from "#server/http/responses.ts"
import { UserInterviewRepository } from "#server/infrastructure/analytics/repositories/user-interview-repository.ts"
import { UserUsageReadRepository } from "#server/infrastructure/analytics/repositories/user-usage-read-repository.ts"
import { teamOrNotFound } from "./base.ts"
import { loadSheet, toSheet } from "./loads-user-sheet.ts"

const TEXTS = "teams.cockpit.users.interview"

export default (router: Router): void => {
  router.patch("/api/teams/dashboard/users/:public_id/interview", signedIn(), teamOrNotFound, async (c) => {
    const { version, notes = null, step = null } = await readJson(c, UserInterviewInput)
    const { actor } = c.var
    const publicId = c.req.param("public_id")
    const result = await new RecordInterviewStep({
      users: new UserUsageReadRepository(),
      interviews: new UserInterviewRepository(),
      policy: new ReadCockpitPolicy(),
      clock: systemClock,
    }).call({ actor, publicId, step, notes, expectedUpdatedAt: versionOf(version) })
    if (result.ok)
      return redirectTo(c, `/teams/dashboard/users/${encodeURIComponent(publicId)}#interview`, {
        notice: t("teams.cockpit.user_interviews.update.saved"),
      })
    if (result.code === "forbidden" || result.code === "not_found") return notFound(c)

    const sheet = await loadSheet({ actor, publicId, today: toCalendarDate(new Date()) })
    if (sheet === null) return c.json({ failed: true }, 500)
    if (!sheet.ok) return notFound(c)
    if (result.code === "conflict")
      return c.json<InterviewConflict, 409>({ errors: { base: [t(`${TEXTS}.conflict`)] }, sheet: toSheet(sheet.value) }, 409)
    // Une étape inconnue est refusée sans phrase, comme en Rails : aucun bouton de la page n'en envoie.
    return sendErrors(c, result.errors.notes ? { notes: [t(`${TEXTS}.too_long`)] } : { step: [] })
  })
}

const ISO_TIME = /^\s*[-+]?\d{4,}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[-+]\d\d(:?\d\d)?)?\s*$/i

/** La version lue à l'ouverture : absente, « pas de ligne » ; illisible, une date qui ne correspond à aucune ligne. */
function versionOf(raw: string | null | undefined): Date | null {
  if (!raw?.trim()) return null
  const read = ISO_TIME.test(raw) ? new Date(raw.trim()) : null
  return read && !Number.isNaN(read.getTime()) ? read : new Date(0)
}
