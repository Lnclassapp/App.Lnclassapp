// ⚡ FRONT · catalog--revision-practice
// Rôle : signale la première interaction sur une réponse, avec repli côté serveur à la correction.
// ADR : 0152
import { Controller } from "@hotwired/stimulus"

export default class extends Controller {
  static values = { url: String }

  start(event) {
    if (this.started || !event.target.name?.startsWith("answers[")) return

    const attempt = this.element.elements.namedItem("revision_attempt")?.value
    const csrf = document.querySelector('meta[name="csrf-token"]')?.content
    if (!attempt || !csrf) return

    this.started = true
    fetch(this.urlValue, {
      method: "POST",
      headers: { "X-CSRF-Token": csrf, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ revision_attempt: attempt }),
      keepalive: true,
    }).catch(() => {
      // La correction enregistre aussi « commencé » si le signal n'a pas été reçu.
    })
  }
}
