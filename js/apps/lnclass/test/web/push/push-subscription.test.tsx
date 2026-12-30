// @vitest-environment happy-dom
import { act } from "react"
import { beforeEach, expect, it, vi } from "vitest"
import { type PushSubscriptionOptions, usePushSubscription } from "#web/screens/push/push-subscription.ts"
import { mount, one } from "../communication/support.tsx"
import { quiet, settle } from "../offline/support.ts"

type Phone = {
  permission: NotificationPermission
  /** La réponse à la boîte de permission ; sans elle, la permission du départ. */
  answer?: NotificationPermission
  mode?: PushSubscriptionOptions["mode"]
  state?: "on" | "off"
  subscribed?: boolean
  subscribeFails?: boolean
  /** Le statut des réponses du serveur. */
  status?: number
}
type Sent = { path: string; body: unknown }
let sent: Sent[]
let warned: unknown[][]
let subscribe: ReturnType<typeof vi.fn>
let requested: number

beforeEach(() => {
  vi.restoreAllMocks()
  sent = []
  requested = 0
  warned = quiet("warn")
})

const Probe = (options: PushSubscriptionOptions) => {
  const push = usePushSubscription(options)
  return (
    <form
      onSubmit={push.reactivate}
      data-visible={push.visible}
      data-outcome={push.outcome}
      data-status={push.status}
      data-busy={push.busy}
    >
      <button type="button" id="accept" hidden={push.acceptHidden} onClick={push.accept} />
    </form>
  )
}
const subscription = { toJSON: () => ({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } }) }
async function build({ permission, answer = permission, mode = "card", state = "on", subscribed, subscribeFails, status = 201 }: Phone) {
  const requestPermission = async () => {
    requested += 1
    return answer
  }
  vi.stubGlobal("PushManager", class {})
  vi.stubGlobal("Notification", { permission, requestPermission })
  subscribe = vi.fn(async () => {
    if (subscribeFails) throw new Error("boom")
    return subscription
  })
  const pushManager = { getSubscription: async () => (subscribed ? subscription : null), subscribe }
  Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({ pushManager }) }, configurable: true })
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    sent.push({ path, body: JSON.parse(String(init.body)) })
    return Response.json({}, { status })
  })
  const page = await mount(<Probe mode={mode} state={state} vapidKey="AQAB" />)
  await act(settle)
  const read = () => {
    const { visible, outcome, status: message, busy } = one(page, "form").dataset
    return { visible, outcome, message: message ?? null, busy, acceptHidden: one(page, "#accept").hidden }
  }
  const run = (event: () => void) =>
    act(async () => {
      event()
      await settle()
    })
  return {
    read,
    accept: () => run(() => one(page, "#accept").click()),
    reactivate: () => run(() => one(page, "form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))),
  }
}
const SUBSCRIBED = { path: "/api/push_subscriptions", body: { endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } } }

it("la boîte de permission n'apparaît qu'au clic ; un accord abonne ce téléphone avec la clé publique, en octets", async () => {
  const phone = await build({ permission: "default", answer: "granted" })
  expect([phone.read().visible, requested, sent]).toEqual(["true", 0, []])
  await phone.accept()
  expect(phone.read()).toMatchObject({ outcome: "activated", message: null, busy: "false" })
  expect(subscribe).toHaveBeenCalledExactlyOnceWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([1, 0, 1]) })
  expect(sent).toEqual([SUBSCRIBED])
})

it("une boîte fermée sans réponse ne vaut pas « bloquées » : le bouton reste", async () => {
  const phone = await build({ permission: "default" })
  await phone.accept()
  expect(phone.read()).toEqual({ visible: "true", outcome: "idle", message: null, busy: "false", acceptHidden: false })
})

it("un refus est dit « bloquées » et retire le bouton ; déjà refusée, la carte reste cachée", async () => {
  const phone = await build({ permission: "default", answer: "denied" })
  await phone.accept()
  expect(phone.read()).toMatchObject({ outcome: "blocked", message: "blocked", acceptHidden: true })
  expect((await build({ permission: "denied" })).read().visible).toBe("false")
})

it.each<[string, Partial<Phone>]>([
  ["l'abonnement échoue", { subscribeFails: true }],
  ["le serveur refuse", { status: 500 }],
])("%s : écrit dans la console, puis le message d'erreur", async (_, failure) => {
  const phone = await build({ permission: "granted", ...failure })
  await phone.accept()
  expect([warned.length, phone.read().message]).toEqual([1, "error"])
})

it.each<[string, Phone, object, Sent[]]>([
  ["déjà abonné : l'abonnement est renvoyé", { permission: "granted", subscribed: true }, { outcome: "idle", message: null }, [SUBSCRIBED]],
  ["permis mais pas abonné : il s'abonne", { permission: "granted" }, { outcome: "idle", message: null }, [SUBSCRIBED]],
  [
    "jamais demandé ici : « autre appareil », « Activer ici »",
    { permission: "default" },
    { outcome: "other_device", acceptHidden: false },
    [],
  ],
  ["bloqué ici", { permission: "denied" }, { outcome: "blocked", message: "blocked", acceptHidden: true }, []],
  ["coupé au profil : rien n'est demandé", { permission: "granted", state: "off" }, { outcome: "idle", message: null }, []],
])("ligne du profil, %s", async (_, phone, expected, calls) => {
  const row = await build({ ...phone, mode: "row" })
  expect(row.read()).toMatchObject(expected)
  expect([sent, requested]).toEqual([calls, 0])
})

it("ligne du profil : un échec de l'accord avec le navigateur est écrit et dit", async () => {
  const phone = await build({ permission: "granted", mode: "row", subscribeFails: true })
  expect([warned.length, phone.read().message]).toEqual([1, "error"])
})

it("réactiver : la préférence d'abord, puis l'abonnement ; un refus du serveur est écrit et dit", async () => {
  const phone = await build({ permission: "granted", mode: "row", state: "off" })
  await phone.reactivate()
  expect(sent).toEqual([{ path: "/api/push_preference", body: { intent: "turn_on" } }, SUBSCRIBED])

  sent = []
  const refused = await build({ permission: "granted", mode: "row", state: "off", status: 500 })
  await refused.reactivate()
  expect([sent.length, warned.length, refused.read().message]).toEqual([1, 1, "error"])
})
