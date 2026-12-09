// ⚡ FRONT · catalog/exercise_card_controller — « Voir plus » / « Voir moins » sur la carte d'un exercice (vue enseignant)
// Rôle : replie l'aperçu à environ 120 px (fondu) ; le sujet complet est déjà dans la page, aucune requête ; le bouton n'apparaît que si le sujet dépasse
// UDR  : ux-assignation-enseignant (carte de l'exercice) · sans JavaScript, la carte reste dépliée et le bouton caché
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = ["body", "inner", "toggle"]
  static values = { expanded: { type: Boolean, default: false }, clip: { type: Number, default: 120 } }

  // KaTeX et la police changent la hauteur après coup : on remesure à leur arrivée ; un morph de page (turbo:morph-element) remesure aussi.
  connect() {
    this.sync()
    this.timer = setTimeout(() => this.sync(), 400)
    document.fonts?.ready.then(() => this.sync())
  }

  disconnect() {
    clearTimeout(this.timer)
  }

  toggle() {
    this.expandedValue = !this.expandedValue
  }

  expandedValueChanged() {
    if (this.hasInnerTarget) this.sync()
  }

  // Le sujet se mesure plié ou non (le contenu interne n'est jamais rogné) ; KaTeX change sa hauteur après coup, d'où l'observateur.
  sync() {
    if (!this.hasInnerTarget) return
    const overflows = this.innerTarget.offsetHeight > this.clipValue + 24
    const clipped = overflows && !this.expandedValue
    const label = this.expandedValue ? this.toggleTarget.dataset.less : this.toggleTarget.dataset.more
    // Écritures idempotentes : un morph de page ou un observateur ne relance rien quand rien ne change.
    if (this.toggleTarget.hidden === overflows) this.toggleTarget.hidden = !overflows
    if (this.element.hasAttribute("data-clipped") !== clipped) this.element.toggleAttribute("data-clipped", clipped)
    if (this.toggleTarget.getAttribute("aria-expanded") !== String(this.expandedValue)) this.toggleTarget.setAttribute("aria-expanded", String(this.expandedValue))
    if (this.toggleTarget.textContent !== label) this.toggleTarget.textContent = label
  }
}
