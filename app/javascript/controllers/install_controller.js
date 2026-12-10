// ⚡ FRONT · install_controller — pop-up d'installation : « Installer » sur Android, mode d'emploi sur Safari iPhone
// Rôle : ouvre la feuille (contrôleur modal) sur l'accueil, téléphone seulement ; fermée sans installer, elle se tait 3 jours sur ce téléphone (localStorage, jamais le serveur) ;
//        ailleurs, l'annonce du navigateur est retenue sans rien montrer
//        jamais deux fenêtres ouvertes : si une autre l'est (ou peut l'être, « Ton premier exercice »), la pop-up s'ouvre juste après sa fermeture
// UDR  : 0078 (amendement du 2026-10-07), XXXX-installation-proposee-a-tous · ADR : 0082, 0049, XXXX journal d'événements (§4.3 : pwa_installed)
import { Controller } from "@hotwired/stimulus"

const STORAGE_KEY = "lnclass.install.later_until"
const LATER_DAYS = 3
const DAY = 24 * 60 * 60 * 1000
const COMPUTER = "(min-width: 64rem)"
const FIRST_EXERCISE_FRAME = "turbo-frame#student_first_exercise_prompt"

// Le navigateur n'annonce l'installation qu'une fois par document : gardée ici, elle sert encore après une visite Turbo.
let deferred = null

// Chantier installation-avant-inscription : retenue sur toute page dès le chargement, sinon Chrome et les navigateurs qui le
// suivent (Samsung Internet, Opera, Edge) montrent leur propre invitation ; seule la pop-up de l'accueil la propose.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferred = event
  })
}

export default class extends Controller {
  static targets = ["android", "ios"]

  connect() {
    this.offer = this.offer.bind(this)
    this.installed = this.installed.bind(this)
    this.appInstalled = this.appInstalled.bind(this)
    if (window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true) return

    // Journal d'événements : l'installation est comptée sur tout écran, même quand la feuille ne s'ouvre pas (ordinateur, « plus tard »).
    window.addEventListener("appinstalled", this.appInstalled)
    if (window.matchMedia(COMPUTER).matches || this.laterUntil() > Date.now()) return

    const agent = navigator.userAgent
    if (/iPhone|iPad/.test(agent) && !/CriOS|FxiOS|EdgiOS/.test(agent)) {
      this.show(this.iosTarget)
    } else {
      if (deferred) this.show(this.androidTarget)
      window.addEventListener("beforeinstallprompt", this.offer)
    }
  }

  disconnect() {
    this.gone = true
    window.removeEventListener("beforeinstallprompt", this.offer)
    window.removeEventListener("appinstalled", this.appInstalled)
  }

  // L'événement du navigateur : signalé au journal (le nom seulement, jamais bloquant), puis la feuille se ferme.
  async appInstalled() {
    try {
      await fetch("/analytics/browser-events", {
        method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "pwa_installed" })
      })
    } catch {
      // Hors ligne : l'installation n'est pas comptée, rien d'autre ne change.
    }
    this.installed()
  }

  offer(event) {
    event.preventDefault()
    deferred = event
    this.show(this.androidTarget)
  }

  async prompt() {
    const event = deferred
    deferred = null
    if (!event) return this.later()
    try {
      await event.prompt()
      const { outcome } = await event.userChoice
      outcome === "accepted" ? this.installed() : this.later()
    } catch {
      this.later()
    }
  }

  // « Plus tard », la croix, Échap ou le fond : la feuille se tait 3 jours sur ce téléphone.
  later() {
    this.remember()
    this.modal?.close()
  }

  dismissed(event) {
    if (event.target.id === "install_banner" && !this.done) this.remember()
  }

  installed() {
    this.done = true
    this.modal?.close()
  }

  remember() {
    try {
      localStorage.setItem(STORAGE_KEY, String(Date.now() + LATER_DAYS * DAY))
    } catch {}
  }

  laterUntil() {
    try {
      return Number(localStorage.getItem(STORAGE_KEY)) || 0
    } catch {
      return 0
    }
  }

  // Le contrôleur modal de la feuille se connecte juste après celui-ci : on l'attend une microtâche.
  async show(target) {
    target.hidden = false
    await this.untilAlone()
    if (this.gone) return
    queueMicrotask(() => this.modal?.open())
  }

  // Jamais deux fenêtres : on attend le cadre « Ton premier exercice » encore en chargement, puis la fermeture de toute fenêtre ouverte.
  async untilAlone() {
    const frame = document.querySelector(FIRST_EXERCISE_FRAME)
    if (frame && !frame.hasAttribute("complete")) {
      await new Promise((resolve) => {
        frame.addEventListener("turbo:frame-load", resolve, { once: true })
        frame.addEventListener("turbo:frame-missing", resolve, { once: true })
      })
      // Le contrôleur modal de la fenêtre l'ouvre juste après le chargement du cadre.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    let other
    while (!this.gone && (other = document.querySelector("dialog[open]:not(#install_banner)"))) {
      // L'événement « close » ne remonte pas : écouté sur la fenêtre elle-même.
      await new Promise((resolve) => other.addEventListener("close", resolve, { once: true }))
    }
  }

  get modal() {
    const element = this.element.querySelector("[data-controller~='modal']")
    return element && this.application.getControllerForElementAndIdentifier(element, "modal")
  }
}
