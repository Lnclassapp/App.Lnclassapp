import { StudentRegistrationInput } from "@lnclass/domain/classroom/dtos/student-registration-input"
import { CredentialsInput } from "@lnclass/domain/identity/dtos/credentials-input"
import { NumberEntryInput } from "@lnclass/domain/identity/dtos/number-entry-input"
import { StudentEntryInput } from "@lnclass/domain/identity/dtos/student-entry-input"
import { EnterByNumber, type Entered } from "@lnclass/domain/identity/use-cases/enter-by-number"
import { type Failure, failure } from "@lnclass/domain/shared/result"
import { SentStudentEntry, StudentEntryBody, type StudentEntryModel } from "#contracts/identity/student-entries.ts"
import { t } from "#i18n/server.ts"
import { redirectToHome, startSession } from "#server/http/authentication.ts"
import { queryParam, readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { recordSignupStarted } from "#server/http/growth.ts"
import { open } from "#server/http/guards.ts"
import { claimPinAttempt, numberEntryLimits, releasePinAttempt } from "#server/http/rate-limit.ts"
import { redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { entryStage, forgetStudentEntry, keepStudentEntry, studentEntry } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { JoinPreviewQuery } from "#server/infrastructure/classroom/queries/join-preview-query.ts"
import {
  authenticationDependencies,
  type KnownDeviceEntry,
  knownAccounts,
  refuseKnownTooMany,
  requestOrigin,
  signInOnKnownDevice,
  tooMany,
} from "./known-device-entry.ts"

const PATH = "/student"
const MODEL_KEYS = [StudentEntryInput.modelKey, NumberEntryInput.modelKey, CredentialsInput.modelKey]

type Stage = Exclude<StudentEntryModel["stage"], "known">
/** Ce que le formulaire a envoyé, complété par l'entrée gardée quand le numéro n'y est pas. */
type Entry = { dto: StudentEntryInput; stage: Stage; linkToken: string | null }

const joinPath = (linkToken: string): string => `/c/${linkToken}`
const registrationPath = (linkToken: string | null): string => (linkToken ? joinPath(linkToken) : "/student-signup")
const linkTokenOf = (raw: string | undefined): string | null => StudentRegistrationInput.normalizeLinkToken(raw ?? null)

/** Un jeton de classe inconnu ou changé est oublié : l'entrée continue sans classe. */
async function screen(stage: Stage, contact: string | null, linkToken: string | null): Promise<StudentEntryModel> {
  const link = await new JoinPreviewQuery().link({ token: linkToken })
  const preview = link && { classroomName: link.classroomName, schoolName: link.schoolName }
  return { stage, contact, known: null, linkToken: preview && linkToken, preview, errors: {} }
}

const onKnownDevice: KnownDeviceEntry = {
  path: PATH,
  screen: (known): StudentEntryModel => ({ stage: "known", contact: null, known, linkToken: null, preview: null, errors: {} }),
  wrongApp: (c) => refuseWrongApp(c, { stage: "contact", contact: null, known: null, linkToken: null, preview: null, errors: {} }),
}

function entryOf(c: AppContext, sent: SentStudentEntry): Entry | null {
  const linkToken = linkTokenOf(sent.link_token)
  if (sent.contact !== undefined) {
    const dto = new StudentEntryInput({ contact: sent.contact, pin: sent.pin ?? null, ...requestOrigin(c) })
    return { dto, stage: "contact", linkToken }
  }
  const kept = studentEntry(c)
  if (!kept?.contact) return null
  const dto = new StudentEntryInput({ contact: kept.contact, pin: sent.pin ?? "", ...requestOrigin(c) })
  return { dto, stage: entryStage(kept), linkToken: linkToken ?? kept.linkToken }
}
const screenOf = ({ dto, stage, linkToken }: Entry) =>
  screen(stage, stage === "contact" ? dto.rawContact || dto.contact : dto.contact, linkToken)

export default (router: Router): void => {
  router.get("/api/student", open(), async (c) => {
    if (c.var.session) return redirectToHome(c)

    await recordSignupStarted(c, { role: "student", flow: "entry" })
    const fresh = Boolean(queryParam(c, "fresh")?.trim())
    const entry = fresh ? forgetStudentEntry(c) : studentEntry(c)
    if (entry?.confirmed) return redirectTo(c, registrationPath(entry.linkToken))

    const linkToken = entry?.linkToken || linkTokenOf(queryParam(c, "link"))
    const known = fresh || entry?.contact || linkToken ? null : await knownAccounts(c, queryParam(c, "account"))
    if (known) return c.json(onKnownDevice.screen(known))
    return c.json(await screen(fresh ? "contact" : entryStage(entry), entry?.contact ?? null, linkToken))
  })

  router.post("/api/student", open(), ...numberEntryLimits(refuseTooMany), async (c) => {
    if (c.var.session) return redirectToHome(c)

    const sent = await readJson(c, StudentEntryBody)
    if (sent.device_account !== undefined) return signInOnKnownDevice(c, sent, onKnownDevice)
    const entry = entryOf(c, sent)
    if (!entry) return redirectTo(c, PATH, { alert: t("identity.student_entries.create.expired") })

    const { dto } = entry
    if (!dto.isLookup && !(await claimPinAttempt(c))) return refuseTooMany(c)
    const enterByNumber = new EnterByNumber({ ...authenticationDependencies(), eventLog: new EventLogRepository() })
    const result = await enterByNumber.call({ dto })
    if (!dto.isLookup && (result.ok || !result.errors.pin?.includes("wrong_pin"))) await releasePinAttempt(c)
    return result.ok ? next(c, result.value, entry) : refuse(c, result, entry)
  })
}

async function next(c: AppContext, { outcome, contact, token, user }: Entered, { dto, linkToken }: Entry): Promise<Response> {
  if (outcome === "signed_in") {
    await startSession(c, token ?? "")
    if (linkToken && user?.isStudent) return redirectTo(c, joinPath(linkToken))
    return redirectToHome(c, { notice: t("identity.sessions.create.signed_in") })
  }
  const confirmed = outcome === "confirmed"
  keepStudentEntry(c, { contact, pin: confirmed ? dto.pin : null, confirmed, linkToken, known: outcome === "known" })
  return redirectTo(c, confirmed ? registrationPath(linkToken) : PATH)
}

/** Le code n'a pas de champ à l'étape du numéro : son erreur se lit en tête. */
async function refuse(c: AppContext, result: Failure, entry: Entry): Promise<Response> {
  const model = await screenOf(entry)
  if (result.code === "conflict") return refuseWrongApp(c, { ...model, stage: "contact", contact: null })

  const { pin } = result.errors
  const onPin = entry.stage === "contact" && pin ? (translateErrors([{ pin }], { modelKey: MODEL_KEYS }).pin ?? []) : []
  const errors = onPin.length > 0 ? { ...result.errors, base: [...(result.errors.base ?? []), ...onPin] } : result.errors
  return sendResult(c, failure(result.code, errors), () => ({}), { modelKey: MODEL_KEYS, extra: model })
}

/** Un compte qui n'est pas élève, dans l'app des élèves : l'entrée s'oublie et le message le dit. */
function refuseWrongApp(c: AppContext, model: StudentEntryModel): Response {
  forgetStudentEntry(c)
  return sendErrors(c, { base: [t("identity.student_entries.create.wrong_app")] }, 422, model)
}

async function refuseTooMany(c: AppContext): Promise<Response> {
  const sent = await readJson(c, SentStudentEntry)
  if (sent.device_account !== undefined) return refuseKnownTooMany(c, sent, onKnownDevice)
  const entry = entryOf(c, sent)
  return tooMany(c, await (entry ? screenOf(entry) : screen("contact", null, linkTokenOf(sent.link_token))))
}
