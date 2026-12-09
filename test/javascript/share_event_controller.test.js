// pilotage-produit, Lot E1 (ADR-XXXX-evenements-d-usage-v2 §4.1) : la copie du lien signale class_link_shared, le genre seulement.
// Lancer : node --test test/javascript/share_event_controller.test.js (aucun navigateur : fetch est simulé).
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import ShareEventController from "../../app/javascript/controllers/share_event_controller.js"

let fetched, fetchFails

beforeEach(() => {
  fetched = []
  fetchFails = false
  globalThis.fetch = async (url, init) => {
    fetched.push({ url, init })
    if (fetchFails) throw new TypeError("réseau coupé")
  }
})

function build(kind) {
  const controller = Object.create(ShareEventController.prototype)
  Object.defineProperty(controller, "kindValue", { value: kind })
  return controller
}

test("la copie poste le nom et le genre seulement, à l'entrée navigateur existante", async () => {
  await build("classroom").copied()

  assert.equal(fetched.length, 1)
  assert.equal(fetched[0].url, "/analytics/browser-events")
  assert.equal(fetched[0].init.method, "POST")
  assert.equal(fetched[0].init.credentials, "same-origin")
  assert.deepEqual(JSON.parse(fetched[0].init.body), { name: "class_link_shared", kind: "classroom" })
})

test("un signalement en échec ne casse rien", async () => {
  fetchFails = true

  await build("school").copied()

  assert.equal(fetched.length, 1)
})

test("l'ouverture du QR poste le canal qr avec le genre, rien d'autre", async () => {
  await build("classroom").qr()

  assert.equal(fetched.length, 1)
  assert.deepEqual(JSON.parse(fetched[0].init.body), { name: "class_link_shared", kind: "classroom", channel: "qr" })
})
