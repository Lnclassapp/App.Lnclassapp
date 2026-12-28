import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { CodeRegenerationInput } from "@lnclass/domain/school/dtos/code-regeneration-input"
import { RegenerateCodesInBulkPolicy } from "@lnclass/domain/school/policies/regenerate-codes-in-bulk-policy"
import { StartCodeRegeneration } from "@lnclass/domain/school/use-cases/start-code-regeneration"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import {
  CodeRegenerationBody,
  type CodeRegenerationModel,
  CodeRegenerationQueryString,
  type CodeRegenerationTarget,
} from "#contracts/teams/code-regenerations.ts"
import { numberWithDelimiter } from "#i18n/format.ts"
import { t } from "#i18n/server.ts"
import { readJson, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { forbidden, notFound, redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { ImportQueue } from "#server/infrastructure/catalog/repositories/import-queue.ts"
import { ImportReportRepository } from "#server/infrastructure/catalog/repositories/import-report-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { CodeRegenerationPreviewQuery } from "#server/infrastructure/school/queries/code-regeneration-preview-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { reportPath, toRunningReport } from "./running-report.ts"

const TEXTS = "teams.code_regenerations.create"
const MISMATCH = "activemodel.errors.models.dtos/school/code_regeneration_input.attributes.typed_count.mismatch"

const targetOf = ({ target }: CodeRegenerationInput): CodeRegenerationTarget | null =>
  ImportKind.CODE_REGENERATIONS.find((kind) => kind === target) ?? null

/** La fenêtre recompte toujours la sélection réelle. */
async function modelOf(target: CodeRegenerationTarget, form: CodeRegenerationInput): Promise<CodeRegenerationModel> {
  const { selection } = form
  const currentYearOnly = form.currentYearOnly === true
  const schoolYear = SchoolYear.current(toCalendarDate(new Date()))
  const { count, scope } = await new CodeRegenerationPreviewQuery().call({
    target,
    selection,
    schoolYear: currentYearOnly ? schoolYear : null,
  })
  return { target, selection: selection.toH(), currentYearOnly, count, scope, schoolYear }
}

/** Le droit avant la cible : un membre qui n'est pas admin reçoit 403, quelle que soit l'adresse (RM-09, RM-22). */
export default (router: Router): void => {
  const policy = new RegenerateCodesInBulkPolicy()

  router.get("/api/teams/schools/code-regenerations/new", team(), async (c) => {
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const { target: asked, all_years: allYears, ...selection } = readQuery(c, CodeRegenerationQueryString)
    const form = new CodeRegenerationInput({ target: asked, selection, currentYearOnly: allYears !== "1" })
    const target = targetOf(form)
    return target === null ? notFound(c) : c.json(await modelOf(target, form))
  })

  router.post("/api/teams/schools/code-regenerations", team(), async (c) => {
    const { actor } = c.var
    if (!policy.call({ actor }).ok) return forbidden(c)
    const {
      target: asked,
      typed_count: typedCount,
      current_year_only: currentYearOnly,
      selection,
    } = await readJson(c, CodeRegenerationBody)
    const dto = new CodeRegenerationInput({ target: asked, typedCount, currentYearOnly, selection })
    const target = targetOf(dto)
    if (target === null) return notFound(c)

    const start = new StartCodeRegeneration({
      reports: new ImportReportRepository(),
      queue: new ImportQueue(),
      schools: new SchoolRepository(),
      classrooms: new ClassroomRepository(),
      policy,
      clock: systemClock,
    })
    const result = await start.call({ actor, dto })
    if (!result.ok && result.code === "conflict")
      return toRunningReport(c, target, { title: `${TEXTS}.already_running_title`, message: `${TEXTS}.already_running.${target}` })
    // Rien n'a été changé, le rapport est en échec : l'équipe est invitée à réessayer.
    if (!result.ok && result.code === "unavailable") return redirectTo(c, "/teams/imports", { alert: t(`${TEXTS}.unavailable`) })
    if (!result.ok && result.code === "invalid") {
      const model = await modelOf(target, dto)
      const errors = result.errors.typed_count
        ? { typed_count: [t(MISMATCH, { number: numberWithDelimiter(model.count) })] }
        : { base: [t(`teams.code_regenerations.form.empty.${target}`)] }
      return sendErrors(c, errors, 422, { model })
    }
    return sendResult(c, result, ({ publicId }) => redirectTo(c, reportPath(publicId), { notice: t(`${TEXTS}.started.${target}`) }))
  })
}
