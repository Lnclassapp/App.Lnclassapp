import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto"
import { PushMessage } from "@lnclass/domain/communication/entities/push-message"
import { PushSubscription } from "@lnclass/domain/communication/entities/push-subscription"
import { expect, test } from "vitest"
import {
  type PushReply,
  type PushTransport,
  type VapidKeys,
  WebPushGateway,
} from "#server/infrastructure/communication/gateways/web-push-gateway.ts"

// Des paires éphémères, en mémoire ; aucun appel réseau.
const newPair = () => {
  const pair = createECDH("prime256v1")
  pair.generateKeys()
  return pair
}
const server = newPair()
const browser = newPair()
const secret = randomBytes(16)
const vapid = {
  publicKey: server.getPublicKey("base64url"),
  privateKey: server.getPrivateKey("base64url"),
  subject: "mailto:contact@example.test",
}
const subscription = {
  id: 1,
  userId: 1,
  endpoint: "https://push.example.test/send/abc",
  p256dh: browser.getPublicKey("base64url"),
  auth: secret.toString("base64url"),
}
const message = new PushMessage({ title: "Lnclass", body: "Ta classe avance", url: "/", tag: "inactive" })

type Sent = { url: URL; headers: Record<string, string>; body: Buffer }
async function deliver(outcome: PushReply | Error, { keys = vapid as VapidKeys, fields = {} as Partial<typeof subscription> } = {}) {
  const sent: Sent[] = []
  const log: string[] = []
  const write = (level: string) => (line: string) => void log.push(`${level} ${line}`)
  const transport: PushTransport = (url, request) => {
    sent.push({ url, ...request })
    return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome)
  }
  const gateway = new WebPushGateway({
    vapidKeys: () => keys,
    transport,
    logger: { info: write("info"), warn: write("warn"), error: write("error") },
  })
  const answer = await gateway.deliver({ subscription: new PushSubscription({ ...subscription, ...fields }), message })
  return { answer, sent, log: log.join("\n") }
}
const CREATED = { status: 201, statusMessage: "Created" }
const reply = (status: number, statusMessage = "") => ({ status, statusMessage })

/** Ce que fait le navigateur (RFC 8291 et 8188) : la charge n'a qu'un enregistrement. */
function decrypt(body: Buffer): unknown {
  const salt = body.subarray(0, 16)
  const sender = body.subarray(21, 21 + body.readUInt8(20))
  const content = body.subarray(21 + sender.length)
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), browser.getPublicKey(), sender])
  const input = Buffer.from(hkdfSync("sha256", browser.computeSecret(sender), secret, info, 32))
  const derive = (label: string, length: number) => Buffer.from(hkdfSync("sha256", input, salt, `Content-Encoding: ${label}\0`, length))
  const decipher = createDecipheriv("aes-128-gcm", derive("aes128gcm", 16), derive("nonce", 12))
  decipher.setAuthTag(content.subarray(-16))
  const plain = Buffer.concat([decipher.update(content.subarray(0, -16)), decipher.final()])
  return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString())
}

test("201 : delivered, avec TTL 12 h, urgence normale, sujet = motif et charge chiffrée", async () => {
  const { answer, sent, log } = await deliver(CREATED)
  expect([answer, log]).toEqual(["delivered", ""])
  expect(sent).toHaveLength(1)
  const [request] = sent
  expect(request?.url.href).toBe(subscription.endpoint)
  expect(request?.headers).toMatchObject({ TTL: "43200", Urgency: "normal", Topic: "inactive", "Content-Encoding": "aes128gcm" })
  expect(request?.headers["Content-Length"]).toBe(String(request?.body.length))
  expect(request?.body.includes("Ta classe avance")).toBe(false)
  expect(decrypt(request?.body ?? Buffer.alloc(0))).toEqual({ title: "Lnclass", body: "Ta classe avance", url: "/", tag: "inactive" })
})

test("la signature VAPID vaut pour l'origine du service, avec notre clé publique", async () => {
  const { sent } = await deliver(CREATED)
  const [, token = "", key] = /^vapid t=(.+), ?k=(.+)$/.exec(sent[0]?.headers.Authorization ?? "") ?? []
  const [header = "", claims = "", signature = ""] = token.split(".")
  expect(key).toBe(vapid.publicKey)
  expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
    aud: "https://push.example.test",
    sub: "mailto:contact@example.test",
  })
  const point = server.getPublicKey()
  const publicKey = createPublicKey({
    format: "jwk",
    key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
  })
  const signed = Buffer.from(`${header}.${claims}`)
  expect(verify("sha256", signed, { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true)
})

test.each<[number, string, "gone" | "retry", string]>([
  [404, "Not Found", "gone", "info [WebPushGateway] gone: InvalidSubscription"],
  [410, "Gone", "gone", "info [WebPushGateway] gone: ExpiredSubscription"],
  [400, "Bad", "gone", "warn [WebPushGateway] gone: ResponseError"],
  [413, "Big", "gone", "warn [WebPushGateway] gone: PayloadTooLarge"],
  [429, "Too Many", "retry", "warn [WebPushGateway] retry: ResponseError"],
  [500, "Boom", "retry", "warn [WebPushGateway] retry: ResponseError"],
  [503, "Down", "retry", "warn [WebPushGateway] retry: ResponseError"],
  [302, "Moved", "retry", "warn [WebPushGateway] retry: ResponseError"],
  // Clés VAPID suspectes : l'abonnement est conservé, l'équipe doit le voir.
  [401, "No", "retry", "error [WebPushGateway] retry: Unauthorized"],
  [403, "Forbidden", "retry", "error [WebPushGateway] retry: Unauthorized"],
  [400, "UnauthorizedRegistration", "retry", "error [WebPushGateway] retry: Unauthorized"],
])("%i %s : %s, au journal avec l'identifiant, le code et l'hôte seulement", async (status, text, answer, line) => {
  const delivery = await deliver(reply(status, text))
  expect(delivery.answer).toBe(answer)
  expect(delivery.log).toBe(`${line} subscription=1 code=${status} host=push.example.test`)
})

test.each(["READ_TIMEOUT", "OPEN_TIMEOUT", "ENOTFOUND", "ECONNRESET", "ERR_TLS_CERT_ALTNAME_INVALID"])(
  "%s : retry, sans lever",
  async (code) => {
    const { answer, log } = await deliver(Object.assign(new Error("réseau"), { code }))
    expect(answer).toBe("retry")
    expect(log).toBe(`warn [WebPushGateway] retry: ${code} subscription=1 code=- host=push.example.test`)
  },
)

test("nos clés VAPID illisibles (configuration) : retry, sans appel réseau, jamais gone", async () => {
  for (const keys of [
    { ...vapid, publicKey: "pas-une-clé" },
    { ...vapid, subject: "contact" },
  ]) {
    const { answer, sent } = await deliver(CREATED, { keys })
    expect([answer, sent]).toEqual(["retry", []])
  }
})

test("les clés écrites par Ruby, avec leurs « = », sont lues", async () => {
  const padded = (key: string) => key.padEnd(Math.ceil(key.length / 4) * 4, "=")
  const keys = { ...vapid, publicKey: padded(vapid.publicKey), privateKey: padded(vapid.privateKey) }
  expect((await deliver(CREATED, { keys })).answer).toBe("delivered")
})

test("des clés d'abonnement illisibles : gone, sans appel réseau", async () => {
  const offCurve = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url")
  for (const fields of [{ p256dh: "pas-une-clé" }, { p256dh: offCurve }, { auth: "court" }]) {
    const { answer, sent } = await deliver(CREATED, { fields })
    expect([answer, sent], JSON.stringify(fields)).toEqual(["gone", []])
  }
})

test("toute autre exception est un bug : elle lève", async () => {
  await expect(deliver(new TypeError("bug"))).rejects.toThrow(TypeError)
  await expect(deliver(new Error("bug"))).rejects.toThrow("bug")
})

test("clés VAPID absentes ou vides : not_configured, sans appel réseau", async () => {
  for (const keys of [
    { publicKey: null, privateKey: null, subject: null },
    { ...vapid, publicKey: "" },
    { ...vapid, privateKey: "  " },
    { ...vapid, subject: null },
  ]) {
    const { answer, sent } = await deliver(CREATED, { keys })
    expect([answer, sent]).toEqual(["not_configured", []])
  }
})

test("une adresse illisible, enregistrée avant qu'on la refuse : abonnement mort, sans envoi ni erreur", async () => {
  const { answer, sent, log } = await deliver(CREATED, { fields: { endpoint: "https://%00.push.example.test/x" } })
  expect(answer).toBe("gone")
  expect(sent).toEqual([])
  expect(log).toContain("warn [WebPushGateway] gone: InvalidSubscriptionAddress subscription=1")
})
