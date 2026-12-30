import { Lockout } from "@lnclass/domain/identity/entities/lockout"
import type { ErrorRecord, Errors } from "@lnclass/domain/shared/errors"
import type { ErrorCode, Failure, Result } from "@lnclass/domain/shared/result"
import { l, t } from "#i18n/server.ts"
import type { AppContext } from "./env.ts"
import { type FormErrors, type FormOptions, translateErrors } from "./errors.ts"
import { HOME_PATHS, SIGN_IN_PATH } from "./paths.ts"

export type FlashKind = "notice" | "alert" | "info"
export type Flash = { kind: FlashKind; message: string }
type FlashOptions = Partial<Record<FlashKind, string>>

/** FORM_STATUSES de RendersResult. */
export const FORM_STATUSES = { invalid: 422, conflict: 422, expired: 422, locked: 429, unavailable: 503 } as const satisfies Partial<
  Record<ErrorCode, number>
>
const OTHER_SCHOOL = "other_school"

type SendOptions = FormOptions & {
  /** true : la route est un formulaire ; « expired » y revient en 422 au lieu de renvoyer à la connexion. Vrai dès qu'un modelKey est donné. */
  form?: boolean
  /** La saisie déjà jugée : ses erreurs passent avant celles du use case. */
  input?: { readonly errors: Errors }
  /** Champs ajoutés au corps d'un refus de formulaire. */
  extra?: Record<string, unknown>
}

export const flashOf = (options: FlashOptions): Flash | undefined => {
  for (const kind of ["alert", "notice", "info"] as const) {
    const message = options[kind]
    if (message) return { kind, message }
  }
  return undefined
}

/** redirect_to : 200 et l'adresse que l'écran doit ouvrir, avec son message éventuel. À l'adresse de Rails (un fichier), une vraie redirection. */
export function redirectTo(c: AppContext, path: string, options: FlashOptions = {}): Response {
  if (!isApi(c)) return c.redirect(path)
  const flash = flashOf(options)
  return c.json({ redirect: path, ...(flash && { flash }) })
}

export const isApi = (c: AppContext): boolean => c.req.path.startsWith("/api/")
/** request_authentication. */
export const signInRequired = (c: AppContext): Response =>
  isApi(c) ? c.json({ redirect: SIGN_IN_PATH }, 401) : redirectTo(c, SIGN_IN_PATH)
export const forbidden = (c: AppContext): Response => c.json({ error: "forbidden" }, 403)
export const notFound = (c: AppContext): Response => c.json({ error: "not_found" }, 404)
/** head :too_many_requests. */
export const tooManyRequests = (c: AppContext): Response => c.json({ error: "rate_limited" }, 429)
/** render_rate_limited : le même refus, dit dans le formulaire. */
export const formRateLimited = (c: AppContext): Response => c.json({ errors: { base: [t("errors.codes.rate_limited")] } }, 429)

/** Des erreurs déjà en français, rendues sous le formulaire. */
export const sendErrors = (
  c: AppContext,
  errors: FormErrors,
  status: 422 | 429 | 503 = 422,
  extra: Record<string, unknown> = {},
): Response => c.json({ ...extra, errors }, status)

/** 422 avec les erreurs d'une saisie (dto.errors), traduites avec son modelKey. */
export const sendInvalid = (c: AppContext, input: { readonly errors: Errors }, options: FormOptions = {}): Response =>
  sendErrors(c, translateErrors([input.errors.toRecord()], { modelKey: modelKeyOf(input), ...options }))

/**
 * render_result : le seul passage d'un Result à une réponse.
 * onSuccess reçoit la valeur et rend une Response, ou un objet envoyé en JSON (200).
 */
export async function sendResult<T>(
  c: AppContext,
  result: Result<T>,
  onSuccess: (value: T) => Response | object | Promise<Response | object>,
  options: SendOptions = {},
): Promise<Response> {
  if (result.ok) {
    const sent = await onSuccess(result.value)
    return sent instanceof Response ? sent : c.json(sent)
  }
  const isForm = options.form ?? (options.modelKey !== undefined || options.input !== undefined)
  switch (result.code) {
    case "forbidden":
      return isOtherSchool(result) ? otherSchool(c) : forbidden(c)
    case "not_found":
      return notFound(c)
    case "expired":
      if (!isForm) return redirectTo(c, SIGN_IN_PATH, { alert: t("errors.session_expired") })
  }
  const known = options.input ? [options.input.errors.toRecord()] : []
  const modelKey = options.modelKey ?? (options.input ? modelKeyOf(options.input) : [])
  return sendErrors(c, translateErrors([...known, failureErrors(result)], { modelKey }), FORM_STATUSES[result.code], options.extra)
}

/** Un échec sans erreur nommée reçoit le message de son code ; un verrou dit jusqu'à quand, à la place de « base ». */
function failureErrors(result: Failure): ErrorRecord {
  const { retry_after, ...named } = result.errors
  if (retry_after) return { ...named, base: [lockedMessage(retry_after[0])] }
  return Object.keys(named).length > 0 ? named : { base: [t(`errors.codes.${result.code}`)] }
}

const isOtherSchool = (result: Failure): boolean => (result.errors.base ?? []).includes(OTHER_SCHOOL)

/** UDR-0098 : une classe d'un autre établissement ramène l'enseignant à son accueil, avec quoi faire ; une écriture le dit sur place. */
const otherSchool = (c: AppContext): Response => {
  const alert = t("errors.codes.other_school")
  if (c.req.method === "GET") return redirectTo(c, HOME_PATHS.teacher_home, { alert })
  return c.json({ error: "forbidden", flash: flashOf({ alert }) }, 403)
}

/** retry_after : « until_recovery », ou des secondes. */
export function lockedMessage(retryAfter: unknown, now: Date = new Date()): string {
  if (retryAfter === Lockout.UNTIL_RECOVERY) return t("errors.locked.until_recovery")
  return t("errors.locked.until", { time: l(new Date(now.getTime() + Number(retryAfter) * 1000), "hour_minute") })
}

/** static modelKey de la classe de la saisie, puis de ses mères (lookup_ancestors). */
function modelKeyOf(input: object): string[] {
  const found: string[] = []
  for (
    let type: unknown = input.constructor;
    typeof type === "function" && type !== Function.prototype;
    type = Object.getPrototypeOf(type)
  ) {
    const key = Object.hasOwn(type, "modelKey") ? (type as { modelKey?: unknown }).modelKey : undefined
    if (typeof key === "string") found.push(key)
  }
  return found
}
