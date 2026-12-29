import { CredentialsInput } from "@lnclass/domain/identity/dtos/credentials-input"
import { NumberEntryInput } from "@lnclass/domain/identity/dtos/number-entry-input"
import { Contact } from "@lnclass/domain/identity/entities/contact"
import { Authenticate } from "@lnclass/domain/identity/use-cases/authenticate"
import { EnterByNumber, type Entered } from "@lnclass/domain/identity/use-cases/enter-by-number"
import type { Failure } from "@lnclass/domain/shared/result"
import type { Context } from "hono"
import { SentSignIn, SignInBody, type SignInModel, type WrongAppModel } from "#contracts/identity/sessions.ts"
import { t } from "#i18n/server.ts"
import { config } from "#server/config.ts"
import { redirectToHome, startSession } from "#server/http/authentication.ts"
import { queryParam, readJson } from "#server/http/body.ts"
import { lnclassApp, userAgent } from "#server/http/client.ts"
import type { AppContext, AppEnv } from "#server/http/env.ts"
import { claimPinAttempt, releasePinAttempt } from "#server/http/rate-limit.ts"
import { redirectTo, sendErrors, sendResult } from "#server/http/responses.ts"
import { entryStage, forgetStudentEntry, keepStudentEntry, studentEntry } from "#server/http/visit-session.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import {
  authenticationDependencies,
  isWrongPin,
  type KnownDeviceEntry,
  knownAccounts,
  refuseKnownTooMany,
  requestOrigin,
  signInOnKnownDevice,
  tooMany,
} from "./known-device-entry.ts"

const SITE_URL = "https://lnclass.com"
/** Le numéro qu'une invitation acceptée laisse pour la connexion, dans la session de Rails. */
const LOGIN_CONTACT_KEY = "login_contact"
/** Le code d'invitation à une salle de révision, posé avant de se connecter. */
const PENDING_INVITATION_COOKIE = "pending_study_room_invitation"
const STUDY_ROOM_INVITATION_PATH = "/salle-de-revision/rejoindre"
const MODEL_KEYS = [NumberEntryInput.modelKey, CredentialsInput.modelKey]

type Stage = Exclude<SignInModel["stage"], "known">
const screen = (stage: Stage, contact: string | null, wrongApp: WrongAppModel | null = null): SignInModel => ({
  stage,
  contact,
  known: null,
  wrongApp,
  errors: {},
})

type Options = {
  /** L'adresse de l'écran, où ramène chaque étape. */
  path: string
  /** Un numéro sans compte ; par défaut, l'écran le dit et propose de créer un compte. */
  newNumber?: (c: AppContext) => Response
}

/** La connexion numéro d'abord : les mêmes règles à /login et à /teacher (TeacherEntriesController hérite de SessionsController). */
export function signInEntry({ path, newNumber }: Options) {
  const onKnownDevice: KnownDeviceEntry = {
    path,
    screen: (known): SignInModel => ({ stage: "known", contact: null, known, wrongApp: null, errors: {} }),
    wrongApp: (c, result) => refuseWrongApp(c, result, "contact"),
  }

  async function show(c: Context<AppEnv>): Promise<Response> {
    const invited = Contact.normalize(takeLoginContact(c))
    if (c.var.session) return redirectToHome(c)

    const fresh = Boolean(queryParam(c, "fresh")?.trim())
    let entry = fresh ? forgetStudentEntry(c) : studentEntry(c)
    if (invited) {
      keepStudentEntry(c, { contact: invited, pin: null, confirmed: false, linkToken: null, known: true })
      entry = studentEntry(c)
    }
    const known = fresh || entry?.contact ? null : await knownAccounts(c, queryParam(c, "account"))
    if (known) return c.json(onKnownDevice.screen(known))
    return c.json(screen(fresh ? "contact" : entryStage(entry), entry?.contact ?? null))
  }

  async function submit(c: Context<AppEnv>): Promise<Response> {
    const sent = await readJson(c, SignInBody)
    if (sent.device_account !== undefined) return signInOnKnownDevice(c, sent, onKnownDevice)
    if (sent.contact !== undefined && sent.pin !== undefined) return signInWithBoth(c, sent.contact, sent.pin)
    if (sent.pin === undefined) return enter(c, new NumberEntryInput({ contact: sent.contact ?? null, ...requestOrigin(c) }), "contact")

    const entry = studentEntry(c)
    if (!entry?.known) return redirectTo(c, path, { alert: t("identity.sessions.create.expired") })
    return enter(c, new NumberEntryInput({ contact: entry.contact, pin: sent.pin, ...requestOrigin(c) }), "pin")
  }

  /** Numéro et code dans le même envoi (gestionnaire de mots de passe, écran d'avant une mise à jour) : une connexion ordinaire. */
  async function signInWithBoth(c: AppContext, contact: string, pin: string): Promise<Response> {
    const dto = new CredentialsInput({ contact, pin, ...requestOrigin(c) })
    if (!(await claimPinAttempt(c))) return refuseTooMany(c)

    const result = await new Authenticate({ ...authenticationDependencies(), eventLog: new EventLogRepository() }).call({ dto })
    if (result.ok || !isWrongPin(result)) await releasePinAttempt(c)
    if (!result.ok && isWrongApp(result)) return refuseWrongApp(c, result, "both")
    return sendResult(c, result, ({ token }) => signedIn(c, token), {
      modelKey: CredentialsInput.modelKey,
      extra: screen("both", dto.rawContact || dto.contact),
    })
  }

  /** Le numéro seul, puis son code. */
  async function enter(c: AppContext, dto: NumberEntryInput, stage: "contact" | "pin"): Promise<Response> {
    if (!dto.isLookup && !(await claimPinAttempt(c))) return refuseTooMany(c)

    const enterByNumber = new EnterByNumber({ ...authenticationDependencies(), eventLog: new EventLogRepository() })
    const result = await enterByNumber.call({ dto, creates: false })
    if (!dto.isLookup && (result.ok || !result.errors.pin?.includes("wrong_pin"))) await releasePinAttempt(c)
    if (!result.ok && isWrongApp(result)) return refuseWrongApp(c, result, "contact")
    const contact = stage === "pin" ? dto.contact : dto.rawContact || dto.contact
    return sendResult(c, result, (entered) => next(c, entered), { modelKey: MODEL_KEYS, extra: screen(stage, contact) })
  }

  function next(c: AppContext, { outcome, contact, token }: Entered): Response | Promise<Response> {
    if (outcome === "signed_in") return signedIn(c, token ?? "")
    keepStudentEntry(c, { contact, pin: null, confirmed: false, linkToken: null, known: outcome === "known" })
    return outcome === "new_number" && newNumber ? newNumber(c) : redirectTo(c, path)
  }

  async function refuseTooMany(c: AppContext): Promise<Response> {
    const sent = await readJson(c, SentSignIn)
    if (sent.device_account !== undefined) return refuseKnownTooMany(c, sent, onKnownDevice)
    const entry = studentEntry(c)
    if (sent.pin !== undefined && sent.contact === undefined && entry?.known) return tooMany(c, screen("pin", entry.contact))
    return tooMany(c, screen(sent.pin !== undefined && sent.contact !== undefined ? "both" : "contact", sent.contact ?? ""))
  }

  return { show, submit, refuseTooMany }
}

const takeLoginContact = (c: AppContext): string | null => {
  const contact = c.var.cookies.session.get(LOGIN_CONTACT_KEY)
  c.var.cookies.session.delete(LOGIN_CONTACT_KEY)
  return typeof contact === "string" ? contact : null
}

/** Un élève venu par l'invitation d'une salle de révision y retourne ; pour les autres, l'invitation s'oublie. */
async function signedIn(c: AppContext, token: string): Promise<Response> {
  await startSession(c, token)
  if (c.var.cookies.encrypted(PENDING_INVITATION_COOKIE)) {
    if (c.var.actor?.isStudent) return redirectTo(c, STUDY_ROOM_INVITATION_PATH)
    c.var.cookies.delete(PENDING_INVITATION_COOKIE)
  }
  return redirectToHome(c, { notice: t("identity.sessions.create.signed_in") })
}

const isWrongApp = ({ code, errors }: Failure): boolean =>
  code === "conflict" && errors.base?.length === 1 && errors.base[0] === Authenticate.WRONG_APP

/** Un compte juste dans la coque d'un autre rôle : ni session, ni numéro gardé ; l'écran dit quelle app ouvrir. */
function refuseWrongApp(c: AppContext, { errors }: Failure, stage: "contact" | "both"): Response {
  const proposed = errors.app?.[0]
  const app = proposed === "android_student" || proposed === "android_teacher" ? proposed : "web"
  const shell = lnclassApp(userAgent(c))
  if (!shell) throw new Error("wrong_app demande une coque Android")
  const { student, teacher } = config().android.apps
  const store = { android_student: student.storeUrl, android_teacher: teacher.storeUrl, web: null }[app]
  forgetStudentEntry(c)
  return sendErrors(c, {}, 422, screen(stage, null, { shell, app, url: store ?? SITE_URL }))
}
