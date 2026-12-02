// dashboard-aarrr, Lot D (ADR XXXX journal d'événements §4.3) : l'événement `appinstalled` du navigateur signale pwa_installed, nom seulement.
// Lancer : node --test test/javascript/install_controller.test.js (aucun navigateur : fetch, window et le DOM sont simulés).
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import InstallController from "../../app/javascript/controllers/install_controller.js"

let fetched, fetchFails

beforeEach(() => {
  fetched = []
  fetchFails = false
  globalThis.fetch = async (url, init) => {
    fetched.push({ url, init })
    if (fetchFails) throw new TypeError("réseau coupé")
  }
})

function build() {
  const controller = Object.create(InstallController.prototype)
  controller.closes = 0
  Object.defineProperty(controller, "modal", { value: { close: () => controller.closes++ } })
  return controller
}

test("appinstalled signale pwa_installed : un POST same-origin, le nom seulement, puis ferme la feuille", async () => {
  const controller = build()
  await controller.appInstalled()

  assert.equal(fetched.length, 1)
  assert.equal(fetched[0].url, "/analytics/browser-events")
  assert.equal(fetched[0].init.method, "POST")
  assert.equal(fetched[0].init.credentials, "same-origin")
  assert.deepEqual(JSON.parse(fetched[0].init.body), { name: "pwa_installed" })
  assert.equal(controller.done, true)
  assert.equal(controller.closes, 1)
})

test("un signalement en échec ne change rien pour la personne : la feuille se ferme quand même", async () => {
  fetchFails = true
  const controller = build()
  await controller.appInstalled()

  assert.equal(controller.closes, 1)
})
