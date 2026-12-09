// ⚡ FRONT · classroom/composer_mode_controller — le champ d'envoi de l'onglet Messages : menu « + » et mode annonce du professeur
// Rôle : le menu <details> (aria-expanded tenu à jour, Échap et clic extérieur le ferment) ; « Annonce » passe le champ en mode annonce
//        (type d'envoi, libellé, indication, bouton) sans recharger la page ; « Annuler » revient au message. Sans JavaScript, les liens ?mode=announcement servent
// UDR  : 0197 · chantier salle-de-revision, lot F
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = ["banner", "menu", "button", "kind", "field", "label", "send"]
  static values = {
    announce: Boolean, announcePlaceholder: String, messagePlaceholder: String, announceSend: String, messageSend: String
  }

  disconnect() {
    this.unlisten()
  }

  announceValueChanged() {
    const announcing = this.announceValue
    this.bannerTarget.hidden = !announcing
    if (this.hasMenuTarget) this.menuTarget.hidden = announcing
    this.kindTarget.value = announcing ? "announcement" : "message"
    this.fieldTarget.placeholder = announcing ? this.announcePlaceholderValue : this.messagePlaceholderValue
    this.labelTarget.textContent = this.fieldTarget.placeholder
    this.sendTarget.setAttribute("aria-label", announcing ? this.announceSendValue : this.messageSendValue)
  }

  announce(event) {
    event.preventDefault()
    this.close()
    this.announceValue = true
    this.fieldTarget.focus()
  }

  cancel(event) {
    event.preventDefault()
    this.announceValue = false
    this.fieldTarget.focus()
  }

  // Événement toggle du <details> : l'état du menu est repris par aria-expanded ; le clic extérieur n'écoute que menu ouvert.
  sync() {
    this.buttonTarget.setAttribute("aria-expanded", String(this.menuTarget.open))
    this.menuTarget.open ? this.listen() : this.unlisten()
  }

  // Échap : ferme et rend le focus au « + ».
  close() {
    if (!this.hasMenuTarget || !this.menuTarget.open) return

    this.menuTarget.open = false
    this.buttonTarget.focus()
  }

  listen() {
    this.outside ??= (event) => {
      if (!this.menuTarget.contains(event.target)) this.menuTarget.open = false
    }
    window.addEventListener("click", this.outside)
  }

  unlisten() {
    if (this.outside) window.removeEventListener("click", this.outside)
  }
}
