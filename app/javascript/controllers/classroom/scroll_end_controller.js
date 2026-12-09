// ⚡ FRONT · classroom/scroll_end_controller — amène le bas de la discussion à l'écran à l'ouverture de l'onglet Messages
// Rôle : défile (page ou conteneur de la fenêtre centrale) jusqu'à l'élément, juste au-dessus du champ d'envoi ; dans la fenêtre,
//        le <dialog> s'ouvre après le chargement du frame : on attend alors que l'élément ait une boîte, puis on défile, une fois
// UDR  : 0197 · chantier ux-salle-de-revision, lot Y
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  connect() {
    if (this.rendered) return this.scroll()

    this.observer = new IntersectionObserver(() => {
      if (!this.rendered) return
      this.observer.disconnect()
      this.scroll()
    })
    this.observer.observe(this.element)
  }

  disconnect() {
    this.observer?.disconnect()
    cancelAnimationFrame(this.frame)
  }

  get rendered() {
    return this.element.getClientRects().length > 0
  }

  scroll() {
    // Une image de plus : le frame vient d'être inséré, Turbo a fini de poser son contenu.
    this.frame = requestAnimationFrame(() => this.element.scrollIntoView({ block: "end", behavior: "instant" }))
  }
}
