// ⚡ FRONT · share_event_controller — signale la copie du code ou du lien de la classe (ou de l'établissement) au journal d'usage
// Rôle : écoute clipboard:copied du bloc de partage et poste « class_link_shared » (genre seulement) à l'entrée navigateur existante ; jamais bloquant, rien n'est lu en retour
// ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.1) · le serveur décide qui écrit (enseignant, direction) et ajoute lui-même le canal « copy » ; aucun tiers, aucune valeur copiée n'est envoyée
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static values = { kind: String }

  async copied() {
    try {
      await fetch("/analytics/browser-events", {
        method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "class_link_shared", kind: this.kindValue })
      })
    } catch {
      // Hors ligne : la copie n'est pas comptée, rien d'autre ne change.
    }
  }
}
