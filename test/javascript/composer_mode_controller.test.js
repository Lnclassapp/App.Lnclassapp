// Salle de révision, lot F (ADR-0153) : menu « + » et mode annonce du champ d'envoi.
// Lancer : node --test test/javascript/composer_mode_controller.test.js (aucun navigateur : cibles et valeurs Stimulus simulées).
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import ComposerModeController from "../../app/javascript/controllers/classroom/composer_mode_controller.js"

let listeners

beforeEach(() => {
  listeners = {}
  globalThis.window = {
    addEventListener: (name, handler) => { listeners[name] = handler },
    removeEventListener: (name) => { delete listeners[name] }
  }
})

function build({ withMenu = true } = {}) {
  const controller = Object.create(ComposerModeController.prototype)
  const attributes = {}
  const targets = {
    banner: { hidden: true },
    menu: { hidden: false, open: false, contains: (node) => node === "inside" },
    button: { setAttribute: (name, value) => { attributes[name] = value }, focus() { this.focused = true } },
    kind: { value: "message" },
    field: { placeholder: "", focus() { this.focused = true } },
    label: { textContent: "" },
    send: { setAttribute: (name, value) => { attributes[`send-${name}`] = value } }
  }
  Object.entries(targets).forEach(([ name, value ]) => {
    Object.defineProperty(controller, `${name}Target`, { value })
    Object.defineProperty(controller, `has${name[0].toUpperCase()}${name.slice(1)}Target`, { value: name !== "menu" || withMenu })
  })
  const values = { announcePlaceholderValue: "Écrire une annonce", messagePlaceholderValue: "Écrire un message", announceSendValue: "Publier l’annonce", messageSendValue: "Envoyer" }
  Object.entries(values).forEach(([ name, value ]) => Object.defineProperty(controller, name, { value }))
  controller.announceValue = false
  return { controller, targets, attributes }
}

const event = () => ({ prevented: false, preventDefault() { this.prevented = true } })

test("choosing « Annonce » switches the field to the announcement mode and closing the menu", () => {
  const { controller, targets } = build()
  targets.menu.open = true
  const choice = event()
  controller.announce(choice)
  assert.equal(choice.prevented, true)
  assert.equal(controller.announceValue, true)
  controller.announceValueChanged()
  assert.equal(targets.kind.value, "announcement")
  assert.equal(targets.field.placeholder, "Écrire une annonce")
  assert.equal(targets.label.textContent, "Écrire une annonce")
  assert.equal(targets.banner.hidden, false)
  assert.equal(targets.menu.hidden, true)
  assert.equal(targets.menu.open, false)
  assert.equal(targets.field.focused, true)
})

test("cancelling returns to the message mode", () => {
  const { controller, targets, attributes } = build()
  controller.announceValue = true
  controller.announceValueChanged()
  assert.equal(attributes["send-aria-label"], "Publier l’annonce")
  const choice = event()
  controller.cancel(choice)
  controller.announceValueChanged()
  assert.equal(choice.prevented, true)
  assert.equal(targets.kind.value, "message")
  assert.equal(targets.field.placeholder, "Écrire un message")
  assert.equal(targets.banner.hidden, true)
  assert.equal(targets.menu.hidden, false)
  assert.equal(attributes["send-aria-label"], "Envoyer")
})

test("the announcement-only field has no menu to hide", () => {
  const { controller, targets } = build({ withMenu: false })
  controller.announceValue = true
  controller.announceValueChanged()
  assert.equal(targets.banner.hidden, false)
  controller.close()
  assert.equal(targets.button.focused, undefined)
})

test("aria-expanded follows the menu, Escape closes it and gives the focus back, an outside click closes it", () => {
  const { controller, targets, attributes } = build()
  targets.menu.open = true
  controller.sync()
  assert.equal(attributes["aria-expanded"], "true")
  assert.ok(listeners.click)
  listeners.click({ target: "inside" })
  assert.equal(targets.menu.open, true)
  listeners.click({ target: "outside" })
  assert.equal(targets.menu.open, false)
  controller.sync()
  assert.equal(attributes["aria-expanded"], "false")
  assert.equal(listeners.click, undefined)

  targets.menu.open = true
  controller.close()
  assert.equal(targets.menu.open, false)
  assert.equal(targets.button.focused, true)
  controller.close()
  controller.disconnect()
  controller.sync()
  controller.disconnect()
})
