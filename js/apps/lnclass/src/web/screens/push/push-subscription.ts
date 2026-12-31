import { type FormEvent, useCallback, useEffect, useState } from "react"
import type { PushIntent } from "#contracts/communication/push-preferences.ts"
import { callApi } from "#web/lib/api.ts"
import { useRefresh } from "#web/lib/navigation-hooks.ts"

export const PUSH_SUBSCRIPTIONS_PATH = "/push_subscriptions"
export const PUSH_PREFERENCE_PATH = "/push_preference"

/** Ce que dit le navigateur ; « idle » : rien de plus que l'état donné par le serveur. */
export type PushOutcome = "idle" | "activated" | "other_device" | "blocked" | "unsupported"

export type PushSubscriptionOptions = {
  /** `card` : la carte sous un résultat ; `row` : la ligne « Notifications » du profil. */
  mode: "card" | "row"
  /** Ligne du profil : l'état du serveur (« none » : l'enseignant ne les a jamais activées). Le changer relance l'accord avec le navigateur. */
  state?: "none" | "on" | "off" | undefined
  vapidKey: string
}

export type PushSubscriptionControls = {
  /** Faux au rendu du serveur, puis tant que le navigateur ne sait pas s'abonner ou refuse : la carte reste cachée. */
  visible: boolean
  outcome: PushOutcome
  /** Le message sous la carte ou la ligne. */
  status: "error" | "blocked" | null
  /** Un échec colore la zone du message, et la couleur reste. */
  failed: boolean
  busy: boolean
  /** Bouton « Oui, me prévenir » ou « Activer ici ». */
  acceptHidden: boolean
  accept(): Promise<void>
  /** À poser en `onSubmit` du formulaire « Réactiver » : s'il sait s'abonner, le navigateur prend la main. */
  reactivate(event: FormEvent<HTMLFormElement>): Promise<void>
}

export const pushSupported = (): boolean => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window

const START = { visible: false, outcome: "idle", status: null, failed: false, busy: false } as const
type State = Pick<PushSubscriptionControls, "visible" | "outcome" | "status" | "failed" | "busy">

/** `push-subscription` : la boîte de permission n'apparaît qu'au clic, jamais au chargement. */
export function usePushSubscription({ mode, state = "off", vapidKey }: PushSubscriptionOptions): PushSubscriptionControls {
  const [current, setCurrent] = useState<State>(START)
  const refresh = useRefresh()
  const change = useCallback((next: Partial<State>) => setCurrent((before) => ({ ...before, ...next })), [])

  const fail = useCallback(
    (error: unknown) => {
      console.warn(error)
      change({ status: "error", failed: true })
    },
    [change],
  )

  useEffect(() => {
    // Une ligne coupée pendant l'accord avec le navigateur ne reçoit plus sa réponse.
    let active = true
    setCurrent(START)
    if (pushSupported()) {
      if (mode === "card") change({ visible: Notification.permission !== "denied" })
      else if (state === "on") {
        reconcile(vapidKey).then(
          (next) => active && change(next),
          (error: unknown) => active && fail(error),
        )
      }
    } else if (state === "none") change({ outcome: "unsupported" })
    return () => {
      active = false
    }
  }, [mode, state, vapidKey, change, fail])

  const accept = useCallback(async () => {
    change({ busy: true })
    try {
      const permission = await Notification.requestPermission()
      // Seul « denied » vaut « bloquées » : une boîte fermée sans réponse (« default ») laisse le bouton tel quel.
      if (permission === "denied") return change({ outcome: "blocked", status: "blocked" })
      if (permission !== "granted") return

      await subscribe(vapidKey)
      change({ outcome: "activated", status: null })
      // La ligne montrait « Coupées » ou « Pas encore activés » : relue, elle propose enfin « Couper ».
      if (mode === "row" && state !== "on") await refresh()
    } catch (error) {
      fail(error)
    } finally {
      change({ busy: false })
    }
  }, [mode, state, vapidKey, change, fail, refresh])

  const reactivate = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      if (!pushSupported()) return

      event.preventDefault()
      try {
        const intent: PushIntent = "turn_on"
        const reply = await callApi(PUSH_PREFERENCE_PATH, { method: "patch", body: JSON.stringify({ intent }) })
        if (!reply.ok) throw new Error(String(reply.status))
        await accept()
      } catch (error) {
        fail(error)
      }
    },
    [accept, fail],
  )

  const isOffered = state === "none" ? current.outcome === "idle" : current.outcome === "other_device"
  const acceptHidden = mode === "card" ? current.outcome === "blocked" : !isOffered
  return { ...current, acceptHidden, accept, reactivate }
}

/** Profil : le serveur dit « activé » ; le navigateur dit s'il est bloqué, déjà abonné, ou sur un autre appareil. */
async function reconcile(vapidKey: string): Promise<Partial<State>> {
  if (Notification.permission === "denied") return { outcome: "blocked", status: "blocked" }
  if (Notification.permission !== "granted") return { outcome: "other_device" }

  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  await (existing ? send(existing) : subscribe(vapidKey))
  return {}
}

async function subscribe(vapidKey: string): Promise<void> {
  const registration = await navigator.serviceWorker.ready
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }
  await send(await registration.pushManager.subscribe(options))
}

async function send(subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON()
  const reply = await callApi(PUSH_SUBSCRIPTIONS_PATH, { method: "post", body: JSON.stringify({ endpoint, keys }) })
  if (!reply.ok) throw new Error(String(reply.status))
}

/** La clé publique VAPID (base64url) attendue par `pushManager.subscribe`, en octets. */
function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url + "=".repeat((4 - (base64Url.length % 4)) % 4)
  const raw = atob(padded.replaceAll("-", "+").replaceAll("_", "/"))
  return Uint8Array.from(raw, (character) => character.charCodeAt(0))
}
