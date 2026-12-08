// ⚡ FRONT · classroom/study_room_window_controller — ouvre une salle de révision dans une fenêtre centrale, sur ordinateur
// Rôle : un lien `data-window-link` charge la salle dans le frame « study_room_window » (lg et plus seulement) ; l'adresse avance ;
//        la fenêtre se ferme à Échap, à la croix, au fond ou au retour du navigateur, et l'adresse revient à la liste
// UDR  : 0197 · s'appuie sur le contrôleur `modal` du même élément (showModal, focus piégé, Échap, focus rendu) · chantier ux-salle-de-revision, lot W
import { Controller } from "@hotwired/stimulus"

const DESKTOP = "(min-width: 64rem)"

export default class extends Controller {
  static targets = ["dialog", "frame"]
  static values = { listUrl: String }

  // `base` : longueur de l'historique à l'ouverture. Chaque écran, envoi de formulaire ou redirection dans la fenêtre ajoute
  // une entrée ; à la fermeture on recule d'autant, quel que soit le rythme de Turbo.
  connect() {
    this.base = null
    this.popped = () => { this.base = null }
    window.addEventListener("popstate", this.popped)
  }

  disconnect() {
    window.removeEventListener("popstate", this.popped)
  }

  // Sur ordinateur, le lien cible le frame ; sinon (téléphone, clic modifié) il navigue comme avant.
  intercept(event) {
    const link = event.target.closest?.("[data-window-link]")
    if (!link) return

    const plain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) && event.button === 0
    if (plain && window.matchMedia(DESKTOP).matches) link.dataset.turboFrame = this.frameTarget.id
    else delete link.dataset.turboFrame
  }

  // Le frame a reçu un écran : la fenêtre s'ouvre, nommée par le h1 de l'écran ; chaque adresse nouvelle est une entrée d'historique.
  loaded() {
    if (this.base === null) this.base = window.history.length - (window.location.pathname === this.listUrlValue ? 0 : 1)
    const title = this.frameTarget.querySelector("h1")?.textContent.trim()
    if (title) this.dialogTarget.setAttribute("aria-label", title)
    if (!this.dialogTarget.open) this.modal?.open()
  }

  // Un lien de la salle qui sort de la fenêtre (la flèche retour vers la liste) : la liste est déjà dessous, on ferme ;
  // toute autre page prend l'écran entier.
  missing(event) {
    event.preventDefault()
    const url = new URL(event.detail.response.url)
    if (url.pathname === this.listUrlValue) this.modal?.close()
    else event.detail.visit(event.detail.response)
  }

  // Fermée (Échap, croix, fond, flèche retour) : le frame est vidé et l'adresse revient à la liste en reculant des entrées ouvertes.
  closed() {
    const steps = this.base === null ? 0 : window.history.length - this.base
    this.base = null
    this.frameTarget.removeAttribute("src")
    this.frameTarget.replaceChildren()
    if (steps > 0) window.history.go(-steps)
  }

  // Avant que Turbo ne garde la page en cache : une fenêtre ouverte ne doit pas y figurer.
  reset() {
    this.base = null
    this.frameTarget.replaceChildren()
    if (this.dialogTarget.open) this.dialogTarget.close()
  }

  get modal() {
    return this.application.getControllerForElementAndIdentifier(this.element, "modal")
  }
}
