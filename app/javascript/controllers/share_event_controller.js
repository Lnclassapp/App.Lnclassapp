// ⚡ FRONT · share_event_controller — signale la copie du code ou du lien, ou l'ouverture du QR, de la classe (ou de l'établissement) au journal d'usage
// Rôle : écoute clipboard:copied et l'ouverture de la fenêtre du QR (modal:opened, posé sur elle seule) et poste « class_link_shared » (genre, et canal « qr » pour le QR) à l'entrée navigateur existante ; jamais bloquant, rien n'est lu en retour
// ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.1) · le serveur décide qui écrit (enseignant, direction) et ajoute lui-même le canal « copy » quand il est absent ; aucun tiers, aucune valeur copiée n'est envoyée
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static values = { kind: String }

  copied() { return this.post({}) }

  // Ouverture de la fenêtre du QR : le QR est déjà rendu dans la page, l'ouverture est le seul geste observable.
  qr() { return this.post({ channel: "qr" }) }

  async post(extra) {
    try {
      await fetch("/analytics/browser-events", {
        method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "class_link_shared", kind: this.kindValue, ...extra })
      })
    } catch {
      // Hors ligne : la copie n'est pas comptée, rien d'autre ne change.
    }
  }
}
