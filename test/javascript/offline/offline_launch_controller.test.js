// Chantier demarrage-app : au lancement (« ?source=app »), le paramètre quitte l'adresse ; une page gardée servie au lancement
// (meta lnclass-launch-served) se recharge au serveur par une visite Turbo en remplacement, avec le paramètre pour dater l'ouverture.
// Lancer : node --test test/javascript/offline/offline_launch_controller.test.js
import "./stimulus_base.js"
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import OfflineLaunchController from "../../../app/javascript/offline/controllers/launch_controller.js"

let served, replaced, visits, locationReplaced

function open(href) {
  globalThis.location = { href, replace: (url) => { locationReplaced = url } }
}

beforeEach(() => {
  served = false
  replaced = []
  visits = []
  locationReplaced = null
  globalThis.document = { querySelector: (selector) => (served && selector.includes("lnclass-launch-served") ? { content: "x" } : null) }
  globalThis.history = { state: { turbo: { restorationIdentifier: "r1" } }, replaceState: (state, _title, url) => replaced.push([ state, url ]) }
  globalThis.Turbo = { visit: (url, options) => visits.push([ url, options ]) }
})

const connect = () => Object.create(OfflineLaunchController.prototype).connect()

test("page du réseau au lancement : le paramètre quitte l'adresse, l'état de Turbo est gardé, aucune visite", () => {
  open("https://lnclass.test/student?source=app&tab=1")
  connect()

  assert.deepEqual(replaced, [ [ { turbo: { restorationIdentifier: "r1" } }, "https://lnclass.test/student?tab=1" ] ])
  assert.deepEqual(visits, [])
})

test("page gardée servie au lancement : visite Turbo de l'adresse avec « source=app », en remplacement", () => {
  served = true
  open("https://lnclass.test/student?source=app")
  connect()

  assert.deepEqual(replaced.map(([ , url ]) => url), [ "https://lnclass.test/student" ])
  assert.deepEqual(visits, [ [ "https://lnclass.test/student?source=app", { action: "replace" } ] ])
})

test("sans Turbo, la page gardée se recharge par location.replace", () => {
  served = true
  globalThis.Turbo = undefined
  open("https://lnclass.test/student?source=app")
  connect()

  assert.equal(locationReplaced, "https://lnclass.test/student?source=app")
})

test("hors lancement (autre source, ou aucune) : rien ne change", () => {
  served = true
  for (const href of [ "https://lnclass.test/student", "https://lnclass.test/student?source=android" ]) {
    open(href)
    connect()
  }

  assert.deepEqual(replaced, [])
  assert.deepEqual(visits, [])
})
