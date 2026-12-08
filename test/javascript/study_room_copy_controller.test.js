// Salle de révision, lot D (ADR-0153) : réponses du serveur à l'envoi d'une copie.
// Lancer : node --test test/javascript/study_room_copy_controller.test.js (aucun navigateur : fetch, localStorage et les cibles Stimulus sont simulés).
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import CopyController from "../../app/javascript/controllers/classroom/study_room_copy_controller.js"

const TEXTS = { saved: "SAVED", saving: "SAVING", device: "DEVICE", removed: "REMOVED", closing: "CLOSING", rejected: "REJECTED" }
let calls, replies, store

beforeEach(() => {
  calls = []
  store = {}
  replies = []
  globalThis.localStorage = { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value } }
  globalThis.document = { querySelector: () => null }
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true })
  globalThis.fetch = async (_url, options) => {
    calls.push(new URLSearchParams(options.body))
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    return { status: reply.status, ok: reply.status >= 200 && reply.status < 300, json: async () => reply.body }
  }
})

function build() {
  const controller = Object.create(CopyController.prototype)
  const status = { textContent: "" }
  const values = {
    urlValue: "/copie", storageKeyValue: "k", sessionUrlValue: "/seance",
    savedTextValue: TEXTS.saved, savingTextValue: TEXTS.saving, deviceTextValue: TEXTS.device, removedTextValue: TEXTS.removed,
    closingTextValue: TEXTS.closing, rejectedTextValue: TEXTS.rejected
  }
  Object.entries(values).forEach(([ name, value ]) => Object.defineProperty(controller, name, { value }))
  Object.defineProperty(controller, "statusTarget", { value: status })
  controller.revision = 2
  controller.deadline = performance.now() + 60000
  controller.acked = JSON.stringify([ [ "answers[q1]", "ancienne" ] ])
  return { controller, status }
}

const entries = [ [ "answers[q1]", "nouvelle" ] ]
const saved = (revision, stored) => ({ status: 200, body: { status: "saved", stored, revision, remaining: 50 } })
const draft = () => JSON.parse(store.k)

test("a stored version is acknowledged and the draft is marked sent", async () => {
  const { controller, status } = build()
  replies.push(saved(2, true))
  await controller.send(entries, 2)
  assert.equal(status.textContent, TEXTS.saved)
  assert.equal(draft().unsynced, false)
})

test("a version ignored by the server with different content is resent as the next version", async () => {
  const { controller, status } = build()
  replies.push(saved(5, false), saved(6, true))
  await controller.send(entries, 2)
  assert.deepEqual(calls.map((call) => call.get("revision")), [ "2", "6" ])
  assert.equal(controller.revision, 6)
  assert.equal(status.textContent, TEXTS.saved)
  assert.equal(draft().revision, 6)
})

test("an ignored version is never shown as saved nor marked sent while the server does not take it", async () => {
  const { controller, status } = build()
  replies.push(saved(5, false), saved(6, false), saved(7, false), saved(8, false), saved(9, false))
  await controller.send(entries, 2)
  assert.equal(status.textContent, TEXTS.device)
  assert.equal(draft().unsynced, true)
  assert.ok(calls.length <= 4)
})

test("an ignored version with the content already stored is a plain acknowledgement", async () => {
  const { controller, status } = build()
  controller.acked = JSON.stringify(entries)
  replies.push(saved(5, false))
  await controller.send(entries, 2)
  assert.equal(calls.length, 1)
  assert.equal(status.textContent, TEXTS.saved)
})

test("a definitive refusal (422 or 404) says so, is not kept for resending and does not loop", async () => {
  for (const code of [ 422, 404 ]) {
    const { controller, status } = build()
    calls.length = 0
    replies.push({ status: code, body: {} })
    await controller.send(entries, 3)
    assert.equal(status.textContent, TEXTS.rejected)
    assert.equal(draft().unsynced, false)
    assert.equal(calls.length, 1)
  }
})

test("a server error or a network failure stays kept on the device", async () => {
  const { controller, status } = build()
  replies.push({ status: 503, body: {} })
  await controller.send(entries, 3)
  assert.equal(status.textContent, TEXTS.device)
  status.textContent = ""
  replies.push(new Error("network"))
  await controller.send(entries, 3)
  assert.equal(status.textContent, TEXTS.device)
})
