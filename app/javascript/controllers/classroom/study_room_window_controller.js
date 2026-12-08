// ⚡ FRONT · classroom/study_room_window_controller — ouvre une salle de révision dans une fenêtre centrale, sur ordinateur
// Rôle : un lien `data-window-link` charge la salle dans le frame « study_room_window » (lg et plus seulement) ; l'adresse avance ;
//        la fenêtre se ferme à Échap, à la croix, au fond ou au retour du navigateur, et l'adresse revient à la liste
// UDR  : 0197 · s'appuie sur le contrôleur `modal` du même élément (showModal, focus piégé, Échap, focus rendu) · chantier ux-salle-de-revision, lot W
import { Controller } from "@hotwired/stimulus"

const DESKTOP = "(min-width: 64rem)"

export default class extends Controller {
  static targets = ["dialog", "frame"]
  static values = { listUrl: String }

  // `base` : index (celui de Turbo) de l'entrée de la liste, posé à l'ouverture. Chaque écran, envoi de formulaire ou
  // redirection dans la fenêtre ajoute une entrée ; à la fermeture on recule jusqu'à `base`, quel que soit le rythme de Turbo.
  connect() {
    this.base = null
    this.popped = (event) => this.popstate(event)
    // À cible égale, l'écouteur de Turbo (posé au démarrage) passe avant le nôtre, même en capture. On le retire et on le
    // repose derrière le nôtre pour pouvoir lui couper la parole (`onPopState` est son gestionnaire public).
    const turboPopped = window.Turbo?.session?.history?.onPopState
    if (turboPopped) window.removeEventListener("popstate", turboPopped, false)
    window.addEventListener("popstate", this.popped, true)
    if (turboPopped) window.addEventListener("popstate", turboPopped, false)
  }

  disconnect() {
    window.removeEventListener("popstate", this.popped, true)
  }

  // Retour du navigateur : encore dans une entrée de la fenêtre (index > base), Turbo n'en fait rien et on va d'un coup
  // à la liste (le nouveau popstate tombe sur la liste, Turbo la restaure ; son index se recale à ce moment).
  // Sur la liste ou avant, la fenêtre n'a plus lieu d'être et Turbo restaure l'écran.
  popstate(event) {
    if (this.base === null) return
    const index = this.index
    if (index > this.base) {
      event.stopImmediatePropagation()
      window.history.go(this.base - index)
    } else {
      // Arrivé sur la liste : l'écran dessous n'a jamais changé, Turbo n'a donc rien à rendre et ne fermerait pas la fenêtre.
      this.base = null
      this.modal?.close()
    }
  }

  get index() {
    return window.history.state?.turbo?.restorationIndex ?? 0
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
    if (this.base === null) this.base = this.index - (window.location.pathname === this.listUrlValue ? 0 : 1)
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
    const steps = this.base === null ? 0 : this.index - this.base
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
