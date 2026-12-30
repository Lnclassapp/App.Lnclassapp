import { beforeEach, expect, test } from "vitest"
import { PushSubscription } from "../../../src/communication/entities/push-subscription.ts"
import { PushSubscriptionPolicy } from "../../../src/communication/policies/push-subscription-policy.ts"
import type { PushSubscriptionRepositoryPort } from "../../../src/communication/ports/push-subscription-repository-port.ts"
import { RegisterPushSubscription } from "../../../src/communication/use-cases/register-push-subscription.ts"
import { actor, codeOf, partial, pushUsers, refusal, unwrap } from "../fakes.ts"

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc"
let registered: unknown[]
let trimmed: unknown[]
beforeEach(() => {
  registered = []
  trimmed = []
})

const subscriptions = partial<PushSubscriptionRepositoryPort>({
  register: async (input) => {
    registered.push(input)
    return new PushSubscription({ id: 31, ...input })
  },
  deleteOldestBeyond: async (input) => {
    trimmed.push(input)
    return 0
  },
})
type Input = Parameters<RegisterPushSubscription["call"]>[0]
const register = (input: Partial<Input> = {}) =>
  new RegisterPushSubscription({ users: pushUsers, subscriptions, policy: new PushSubscriptionPolicy() }).call({
    actor: actor("student", 5),
    sessionId: 9,
    endpoint: ENDPOINT,
    p256dh: "BPkey",
    auth: "authkey",
    ...input,
  })

test("l'abonnement est rattaché à l'acteur et à la session courante", async () => {
  expect(unwrap(await register()).id).toBe(31)
  expect(registered).toEqual([{ userId: 5, sessionId: 9, endpoint: ENDPOINT, p256dh: "BPkey", auth: "authkey" }])
})

test("l'abonnement d'un enseignant va à son compte", async () => {
  expect(codeOf(await register({ actor: actor("teacher", 6) }))).toBe("ok")
  expect(registered).toMatchObject([{ userId: 6, sessionId: 9 }])
})

test("l'équipe est refusée, rien n'est gardé", async () => {
  expect(codeOf(await register({ actor: actor("team", 6) }))).toBe("forbidden")
  expect(registered).toEqual([])
})

test.each([
  null,
  "",
  "http://fcm.googleapis.com/x",
  "https://localhost/x",
  "https://127.0.0.1/x",
  "https://[::1]/x",
  "https://user:pw@fcm.googleapis.com/x",
  "not a url",
  `https://fcm.googleapis.com/${"a".repeat(2050)}`,
  "ftp://fcm.googleapis.com/x",
  "https://metadata.google.internal/x",
  "https://evil.example/x",
  "https://fcm.googleapis.com:8443/x",
  "https://fcm.googleapis.com.evil.example/x",
  "https://push.apple.com/x",
  "https://evilpush.apple.com/x",
  "https://x.notify.windows.com.evil.example/x",
  // Ce que `new URL` corrigerait en silence, et qu'URI.parse de Ruby refuse.
  "https:\\\\fcm.googleapis.com\\x",
  " https://fcm.googleapis.com/x",
  "https://fcm.googleapis.com/x\n",
  "https://fcm.googleapis.com/é",
  // Des hôtes que la RFC 3986 admet et que `new URL`, donc l'envoi, refuse.
  "https://%00.notify.windows.com/x",
  "https://evil.example%2F.push.apple.com/x",
])("l'adresse %j, hors de la liste fermée des services de push, est invalide", async (endpoint) => {
  expect(refusal(await register({ endpoint }))).toEqual({ code: "invalid", errors: { endpoint: ["invalid"] } })
  expect(registered).toEqual([])
})

test.each([
  ENDPOINT,
  "https://android.googleapis.com/gcm/send/abc",
  "https://updates.push.services.mozilla.com/wpush/v2/abc",
  "https://web.push.apple.com/abc",
  "https://wns2-par02p.notify.windows.com/w/?token=abc",
  "https://FCM.googleapis.com:443/x",
])("l'adresse %s d'un service de push de navigateur est acceptée", async (endpoint) => {
  expect(codeOf(await register({ endpoint }))).toBe("ok")
})

test("un enregistrement garde les cinq abonnements les plus récents de l'élève", async () => {
  await register()

  expect(trimmed).toEqual([{ userId: 5, limit: 5 }])
})

test("un enregistrement invalide ne supprime rien", async () => {
  await register({ endpoint: "https://evil.example/x" })

  expect(trimmed).toEqual([])
})

test("un visiteur est refusé", async () => {
  expect(codeOf(await register({ actor: null }))).toBe("forbidden")
})

test.each<[string, Partial<Input>, Record<string, unknown>]>([
  ["p256dh vide", { p256dh: "" }, { p256dh: ["invalid"] }],
  ["auth absente", { auth: null }, { auth: ["invalid"] }],
  ["auth trop longue", { auth: "a".repeat(300) }, { auth: ["invalid"] }],
])("clé %s : invalide", async (_case, input, errors) => {
  expect(refusal(await register(input)).errors).toEqual(errors)
  expect(registered).toEqual([])
})
