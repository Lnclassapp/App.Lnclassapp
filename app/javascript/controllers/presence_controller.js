// ⚡ FRONT · presence_controller.js — battement du temps passé : un POST vide par minute, onglet visible et interaction récente
// Rôle : ne lit ni n'envoie rien de la page ; le serveur tient l'écart de 50 s et le plafond ; un battement perdu est une minute non comptée
// ADR  : XXXX (temps passé et suivi des entretiens) §4, §6 · UDR : « Mesure du temps passé (invisible) »
import { Controller } from "@hotwired/stimulus"

const INTERACTION_WINDOW_MS = 60_000
const EVENTS = ["pointerdown", "keydown", "touchstart", "scroll"]

export default class extends Controller {
  static values = { url: String, interval: { type: Number, default: 60_000 } }

  connect() {
    this.lastInteraction = 0
    this.remember = () => { this.lastInteraction = Date.now() }
    EVENTS.forEach((name) => window.addEventListener(name, this.remember, { passive: true, capture: true }))
    this.start()
  }

  disconnect() {
    EVENTS.forEach((name) => window.removeEventListener(name, this.remember, { capture: true }))
    this.stop()
  }

  intervalValueChanged() {
    if (this.timer) this.start()
  }

  start() {
    this.stop()
    this.timer = setInterval(() => this.beat(), this.intervalValue)
  }

  stop() {
    clearInterval(this.timer)
    this.timer = null
  }

  beat() {
    if (!this.hasUrlValue || document.visibilityState !== "visible") return
    if (Date.now() - this.lastInteraction >= INTERACTION_WINDOW_MS) return

    const token = document.querySelector("meta[name=csrf-token]")?.content
    fetch(this.urlValue, {
      method: "POST",
      headers: { "X-CSRF-Token": token || "" },
      credentials: "same-origin",
      keepalive: true
    }).catch(() => {
      // Un battement perdu est une minute non comptée, jamais une erreur à montrer (ADR §5 : sous-estimation assumée).
    })
  }
}
