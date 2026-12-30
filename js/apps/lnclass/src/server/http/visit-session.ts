import type { Failure } from "@lnclass/domain/shared/result"
import type { Json } from "@lnclass/rails-compat"
import { t } from "#i18n/server.ts"
import type { AppContext } from "./env.ts"
import { redirectTo } from "./responses.ts"

// Ce que Rails range dans sa session, sous les mêmes clés : un parcours commencé sur l'un finit sur l'autre.
const ENTRY_KEY = "student_entry"
const ENTRY_SCHOOL_KEY = "student_entry_school"
const ENTRY_TTL_SECONDS = 30 * 60
const RETURN_KEY = "billing_return_to"
const FIRST_EXERCISE_KEY = "first_exercise_done"
const CLEAR_CACHE_KEY = "clear_site_cache"
const SUBSCRIPTION_PATH = "/abonnement"

type Hash = { [key: string]: Json | undefined }
const nowSeconds = (): number => Math.floor(Date.now() / 1000)
const textOrNull = (value: Json | undefined): string | null => (typeof value === "string" ? value : null)
const read = (c: AppContext, key: string): Hash | null => {
  const data = c.var.cookies.session.get(key)
  return typeof data === "object" && data !== null && !Array.isArray(data) ? data : null
}
/** Une donnée de plus de 30 minutes est effacée et vaut absence. */
function fresh(c: AppContext, key: string): Hash | null {
  const data = read(c, key)
  if (!data) return null
  if (nowSeconds() - Number(data.at ?? 0) <= ENTRY_TTL_SECONDS) return data
  c.var.cookies.session.delete(key)
  return null
}

/** Le numéro et le code tapés à l'entrée des élèves, gardés 30 minutes, dans la session chiffrée seulement. known : le numéro a un compte. */
export type StudentEntry = {
  readonly contact: string | null
  readonly pin: string | null
  readonly confirmed: boolean
  readonly linkToken: string | null
  readonly known: boolean
}
const toEntry = (data: Hash): StudentEntry => ({
  contact: textOrNull(data.contact),
  pin: textOrNull(data.pin),
  confirmed: data.confirmed === true,
  linkToken: textOrNull(data.link_token),
  known: data.known === true,
})

export function studentEntry(c: AppContext): StudentEntry | null {
  const data = fresh(c, ENTRY_KEY)
  return data && toEntry(data)
}
/** L'écran où en est l'entrée. */
export const entryStage = (entry: StudentEntry | null): "contact" | "pin" | "new_account" =>
  !entry?.contact ? "contact" : entry.known ? "pin" : "new_account"
/** Une entrée dont le numéro n'a pas de compte. */
export function newNumberEntry(c: AppContext): StudentEntry | null {
  const entry = studentEntry(c)
  return entry && !entry.known && entry.contact?.trim() ? entry : null
}
export function confirmedStudentEntry(c: AppContext): StudentEntry | null {
  const entry = studentEntry(c)
  return entry?.confirmed ? entry : null
}
export const keepStudentEntry = (
  c: AppContext,
  { contact, pin, confirmed, linkToken, known = false }: Omit<StudentEntry, "known"> & { known?: boolean },
): void => c.var.cookies.session.set(ENTRY_KEY, { contact, pin, confirmed, link_token: linkToken, known, at: nowSeconds() })
/** Oublie l'entrée et rend ce qu'il faut pour la recommencer : le numéro et le lien, jamais le code. */
export function forgetStudentEntry(c: AppContext): StudentEntry | null {
  const data = read(c, ENTRY_KEY)
  c.var.cookies.session.delete(ENTRY_KEY)
  return data && { ...toEntry(data), pin: null, confirmed: false, known: false }
}

/** L'établissement choisi pendant l'entrée, 30 minutes. */
export const keepEntrySchool = (c: AppContext, publicId: string): void =>
  c.var.cookies.session.set(ENTRY_SCHOOL_KEY, { public_id: publicId, at: nowSeconds() })
export const entrySchoolPublicId = (c: AppContext): string | null => textOrNull(fresh(c, ENTRY_SCHOOL_KEY)?.public_id)?.trim() || null

/** subscription_required? : un contenu réservé aux abonnés. */
export const isSubscriptionRequired = (result: Failure): boolean => (result.errors.base ?? []).includes("subscription_required")
/** Envoie à l'abonnement ; returnTo, un chemin de l'application, y ramène après l'activation. Toute autre adresse est ignorée. */
export function redirectSubscriptionRequired(c: AppContext, { returnTo }: { returnTo: unknown }): Response {
  if (typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//"))
    c.var.cookies.session.set(RETURN_KEY, returnTo)
  return redirectTo(c, SUBSCRIPTION_PATH, { info: t("billing.subscription_required") })
}
/** session.delete(:billing_return_to) : l'adresse gardée, une seule fois. */
export function takeBillingReturn(c: AppContext): string | null {
  const path = textOrNull(c.var.cookies.session.get(RETURN_KEY))
  c.var.cookies.session.delete(RETURN_KEY)
  return path
}

/** flash[:clear_site_cache] : la déconnexion demande que la prochaine page entière fasse vider le cache HTTP du navigateur. */
export const askCacheClearing = (c: AppContext): void => c.var.cookies.session.set(CLEAR_CACHE_KEY, true)
export const isCacheClearingAsked = (c: AppContext): boolean => c.var.cookies.session.get(CLEAR_CACHE_KEY) === true
export function forgetCacheClearing(c: AppContext): void {
  if (isCacheClearingAsked(c)) c.var.cookies.session.delete(CLEAR_CACHE_KEY)
}

/** La fenêtre « Ton premier exercice » : tant que la session d'un élève ne dit pas qu'il en a rendu un. */
export const hasFirstExercisePrompt = (c: AppContext): boolean =>
  c.var.actor?.role === "student" && !c.var.cookies.session.get(FIRST_EXERCISE_KEY)
export const markFirstExerciseDone = (c: AppContext): void => c.var.cookies.session.set(FIRST_EXERCISE_KEY, true)
