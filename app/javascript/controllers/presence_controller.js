// ⚡ FRONT · presence_controller.js — battement du temps passé : un POST vide par minute, onglet visible et interaction récente
// Rôle : ne lit ni n'envoie rien de la page ; le serveur tient l'écart de 50 s et le plafond ; un battement perdu est une minute non comptée
// ADR  : XXXX (temps passé et suivi des entretiens) §4, §6 · UDR : « Mesure du temps passé (invisible) »
import { Controller } from "@hotwired/stimulus"

const EVENTS = ["pointerdown", "keydown", "touchstart", "scroll"]

// Turbo Drive remplace <body> à chaque visite : le contrôleur est déconnecté puis reconnecté. L'état qui doit survivre (dernière interaction,
// date du dernier battement) vit donc ici, au niveau du module, et non dans l'instance : changer de page ne remet rien à zéro.
const memory = { lastInteraction: 0, lastBeat: null }

export default class extends Controller {
  // interactionWindow : durée après une interaction pendant laquelle l'utilisateur compte comme présent (réglée courte par les tests système)
  static values = { url: String, interval: { type: Number, default: 60_000 }, interactionWindow: { type: Number, default: 60_000 } }

  connect() {
    this.remember = () => { memory.lastInteraction = Date.now() }
    EVENTS.forEach((name) => window.addEventListener(name, this.remember, { passive: true, capture: true }))
    memory.lastBeat ??= Date.now()
    this.start()
  }

  disconnect() {
    EVENTS.forEach((name) => window.removeEventListener(name, this.remember, { capture: true }))
    this.stop()
  }

  intervalValueChanged() {
    if (this.timer) this.start()
  }

  // Le prochain battement tombe un intervalle après le dernier, quelles que soient les reconnexions entre-temps.
  start() {
    this.stop()
    const wait = Math.max(0, memory.lastBeat + this.intervalValue - Date.now())
    this.timer = setTimeout(() => this.tick(), wait)
  }

  stop() {
    clearTimeout(this.timer)
    this.timer = null
  }

  tick() {
    memory.lastBeat = Date.now()
    this.beat()
    this.start()
  }

  beat() {
    if (!this.hasUrlValue || document.visibilityState !== "visible") return
    if (Date.now() - memory.lastInteraction >= this.interactionWindowValue) return

    const token = document.querySelector("meta[name=csrf-token]")?.content
    fetch(this.urlValue, {
      method: "POST",
      headers: { "X-CSRF-Token": token || "" },
      credentials: "same-origin",
      keepalive: true
    }).then((response) => {
      // fetch ne rejette pas sur 4xx/5xx : on le signale en console sans rien montrer à l'utilisateur.
      if (response.status !== 204) console.warn(`presence: réponse ${response.status}`)
    }).catch(() => {
      // Un battement perdu est une minute non comptée, jamais une erreur à montrer (ADR §5 : sous-estimation assumée).
    })
  }
}
