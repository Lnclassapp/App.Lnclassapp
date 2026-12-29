import { useCallback, useContext, useRef, useState } from "react"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { callApi, type Errors, errorsOf, flashOf, isStale, type Method, redirectOf, ScreenError } from "./api.ts"
import { flashCookie } from "./flash.ts"
import { useFrame } from "./frame.ts"
import { ModalContext } from "./modal-context.ts"
import { useMaybeRouter, useRefresh, useVisit } from "./navigation-hooks.ts"
import { SIGN_IN_PATH } from "./paths.ts"
import { markShellStale } from "./shell-context.tsx"
import { flashToast, toast } from "./toasts.ts"

export type ActionResult<T> = { ok: true; data: T } | { ok: false; status: number; errors: Errors; data: unknown }
export type ActionOptions<T> = {
  /** Après une réponse 2xx, avant la redirection. Rendre `false` garde la page telle quelle : ni redirection ni relecture. */
  onSuccess?: ((data: T) => unknown) | undefined
  onFailure?: ((result: { status: number; errors: Errors; data: unknown }) => void) | undefined
  /** `data-modal-keep-open` : la fenêtre reste ouverte après un envoi réussi. */
  keepOpen?: boolean | undefined
  /** `data-turbo-frame="_top"` : la redirection quitte le cadre. */
  top?: boolean | undefined
}

export type Action<T> = {
  /** Null si un envoi est déjà en cours. */
  run(path: string, init?: { method?: Method; body?: unknown }): Promise<ActionResult<T> | null>
  pending: boolean
  /** Accepté par le serveur ; la page suivante arrive. */
  accepted: boolean
  errors: Errors
  /** L'envoi n'a pas pu partir : réseau coupé. */
  offline: boolean
}

const t = scope(common, "errors.codes")
const REFUSALS: Readonly<Record<number, string>> = {
  403: t(".forbidden"),
  404: t(".not_found"),
  429: t(".rate_limited"),
  503: t(".unavailable"),
}

const encode = (body: unknown): BodyInit | null =>
  body === undefined || body === null ? null : typeof body === "string" || body instanceof FormData ? body : JSON.stringify(body)

/**
 * Une écriture : un envoi à la fois, message flash, erreurs de champs, redirection et relecture de la page, comme Turbo.
 * Un refus sans erreur de champ (403, 404, 429, 503) se dit dans une notification ; une panne affiche la page d'erreur.
 */
export function useAction<T = unknown>(options: ActionOptions<T> = {}): Action<T> {
  const [state, setState] = useState<Omit<Action<T>, "run">>({ pending: false, accepted: false, errors: {}, offline: false })
  const [fatal, setFatal] = useState<ScreenError | null>(null)
  const busy = useRef(false)
  const latest = useRef(options)
  latest.current = options
  const router = useMaybeRouter()
  const frame = useFrame()
  const visit = useVisit()
  const refresh = useRefresh()
  const modal = useContext(ModalContext)

  const run = useCallback<Action<T>["run"]>(
    async (path, init = {}) => {
      if (busy.current) return null
      busy.current = true
      setState((before) => ({ ...before, pending: true, offline: false }))
      const settle = (errors: Errors, offline = false) => {
        busy.current = false
        setState({ pending: false, accepted: false, errors, offline })
      }

      let reply: Awaited<ReturnType<typeof callApi>>
      try {
        reply = await callApi(path, { method: init.method ?? "post", body: encode(init.body) })
      } catch (error) {
        settle({}, true)
        if (!(error instanceof ScreenError)) throw error
        frame?.onOffline?.()
        const result = { status: 0, errors: {}, data: null }
        latest.current.onFailure?.(result)
        return { ok: false, ...result }
      }

      const { ok, status, reload, body } = reply
      const flash = flashOf(body)
      const target = redirectOf(body) ?? (status === 401 ? SIGN_IN_PATH : null)
      const { keepOpen = false, top = false } = latest.current
      try {
        if (ok && latest.current.onSuccess?.(body as T) === false) {
          if (flash) flashToast(flash)
          return { ok: true, data: body as T }
        }
        if (ok || target) {
          setState((before) => ({ ...before, accepted: true, errors: {} }))
          // Une connexion ou une déconnexion change tout le cadre : la page entière repart du serveur, qui garde le message.
          if (target && (status === 401 || reload)) return leave(target, flash, { ok, status, body })
          const next = target ?? (keepOpen ? null : modal?.home)
          if (flash) flashToast(flash, Boolean(next))
          if (!keepOpen) modal?.close()
          // Comme Turbo, plus rien de gardé n'est vrai après une écriture.
          router?.clearCache()
          markShellStale()
          if (next) await visit(next, { top, written: true })
          else await refresh({ frameClosed: !keepOpen && modal?.closesFrame === true })
          return outcome({ ok, status, body })
        }
      } finally {
        settle({})
      }

      const errors = errorsOf(body)
      settle(errors ?? {})
      if (flash) flashToast(flash)
      const result = { status, errors: errors ?? {}, data: body }
      latest.current.onFailure?.(result)
      if (isStale(body)) {
        modal?.close()
        router?.clearCache()
        await refresh({ frameClosed: modal?.closesFrame === true })
      }
      if (!errors && !flash) {
        const refusal = REFUSALS[status]
        if (refusal) toast(refusal, { type: "error" })
        else setFatal(new ScreenError(status))
      }
      return { ok: false, ...result }
    },
    [router, frame, visit, refresh, modal],
  )

  if (fatal) throw fatal
  return { run, ...state }
}

type Reply = { ok: boolean; status: number; body: unknown }
const outcome = <T>({ ok, status, body }: Reply): ActionResult<T> =>
  ok ? { ok: true, data: body as T } : { ok: false, status, errors: {}, data: body }

function leave<T>(target: string, flash: ReturnType<typeof flashOf>, reply: Reply): ActionResult<T> {
  // biome-ignore lint/suspicious/noDocumentCookie: cookie d'une minute, lu au prochain rendu ; cookieStore manque aux navigateurs visés
  if (flash) document.cookie = flashCookie(flash)
  window.location.assign(target)
  return outcome(reply)
}
