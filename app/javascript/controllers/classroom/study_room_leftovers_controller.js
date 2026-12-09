// ⚡ FRONT · classroom/study_room_leftovers_controller — « Séance terminée » : signale ce qui est resté sur l'appareil
// Rôle : si la copie gardée sur cet appareil n'est jamais partie avant l'échéance, affiche l'avis ; le brouillon est ensuite effacé
// ADR  : 0153 · UDR : 0197 (Retours d'interface, échéance atteinte avant la synchronisation)
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static targets = [ "notice" ]
  static values = { storageKey: String }

  connect() {
    let draft = null
    try { draft = JSON.parse(localStorage.getItem(this.storageKeyValue)) } catch { draft = null }
    if (draft?.unsynced) this.noticeTarget.hidden = false
    try { localStorage.removeItem(this.storageKeyValue) } catch { /* rien à effacer */ }
  }
}
