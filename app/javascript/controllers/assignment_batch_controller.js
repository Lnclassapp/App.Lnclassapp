// ⚡ FRONT · assignment_batch_controller — le devoir que l'enseignant compose : cases « Choisir », bandeau d'envoi, sélection gardée d'une leçon à l'autre
// Rôle : tient la liste des exercices choisis (identifiants publics, 10 au plus) dans localStorage (clé lnclass-batch-<enseignant>), coche les cases `[data-batch-choice]` de la page, affiche « n exercices choisis », ajoute les identifiants au formulaire « Envoyer à <classe> » ; vide la sélection quand le compte rendu de l'envoi arrive
// ADR  : sujets-de-devoir (ajout du 2026-10-30) · UDR : 0149 §3 (Devoir composé par l'enseignant) · lecture et écriture du stockage sous try/catch : un navigateur qui le refuse garde la sélection le temps de la page
import { Controller } from "@hotwired/stimulus"

// Les cases sont dans les feuilles, le bandeau est ailleurs dans la page : un clic sur une case se lit à l'écoute du document.
const REDRAW_EVENTS = ["turbo:render", "turbo:morph", "turbo:frame-render"]

export default class extends Controller {
  static targets = ["status", "limit", "selection", "count"]
  static values = { key: String, max: Number, one: String, other: String, unknownTitle: String }

  connect() {
    this.onClick = this.onClick.bind(this)
    this.redraw = this.redraw.bind(this)
    document.addEventListener("click", this.onClick)
    REDRAW_EVENTS.forEach((name) => document.addEventListener(name, this.redraw))
    this.render()
  }

  disconnect() {
    document.removeEventListener("click", this.onClick)
    REDRAW_EVENTS.forEach((name) => document.removeEventListener(name, this.redraw))
  }

  // Le compte rendu de l'envoi arrive (Turbo Stream) : les exercices sont partis, la sélection est vidée.
  statusTargetConnected(status) {
    if (status.dataset.sent !== "true") return

    this.ids = []
    this.save()
    this.render()
  }

  onClick(event) {
    const box = event.target.closest && event.target.closest("[data-batch-choice]")
    if (!box) return

    const id = box.dataset.batchChoice
    const ids = this.selected()
    if (this.hasStatusTarget) this.statusTarget.hidden = true
    if (ids.some((item) => item.id === id)) {
      this.ids = ids.filter((item) => item.id !== id)
    } else if (ids.length >= this.maxValue) {
      this.limitTarget.hidden = false
      return
    } else {
      this.ids = [...ids, { id, title: box.dataset.batchTitle }]
    }
    this.limitTarget.hidden = true
    this.save()
    this.render()
  }

  clear() {
    this.ids = []
    this.limitTarget.hidden = true
    this.save()
    this.render()
  }

  // Au moment de l'envoi (formdata) : les exercices choisis rejoignent le formulaire de la classe.
  fill(event) {
    event.target.querySelector("[data-batch-error]").replaceChildren()
    event.formData.delete("exercise_public_ids[]")
    this.selected().forEach(({ id }) => event.formData.append("exercise_public_ids[]", id))
    if (event.target.querySelector("[data-batch-days]").hidden) event.formData.delete("weekdays[]")
  }

  editDays(event) {
    const button = event.currentTarget
    const days = document.getElementById(button.getAttribute("aria-controls"))
    days.hidden = false
    button.setAttribute("aria-expanded", "true")
    button.hidden = true
    days.querySelector("input").focus()
  }

  preview(event) {
    const dialog = event.target.closest("dialog")
    if (!dialog) return

    const titles = dialog.querySelector("[data-batch-titles]")
    if (!titles) return

    // Un rafraîchissement Turbo peut remplacer l'aperçu sans reconnecter son contrôleur.
    if (event.type === "modal:opened") {
      const form = dialog.querySelector("form")
      this.application.getControllerForElementAndIdentifier(form, "classroom--next-session")?.update()
    }

    const selected = this.selected()
    titles.replaceChildren(...selected.map(({ title }) => {
      const line = document.createElement("li")
      line.className = "py-2 text-sm text-ink"
      line.textContent = title || this.unknownTitleValue
      return line
    }))
    const checked = [...dialog.querySelectorAll("[data-batch-day-label]:checked")]
    dialog.querySelector("[data-batch-days-summary]").textContent = checked.length > 0
      ? ` · ${checked.map((day) => day.dataset.batchDayLabel).join(", ")}` : ""
    const send = dialog.querySelector("[data-batch-send]")
    send.textContent = (selected.length === 1 ? send.dataset.batchSendOne : send.dataset.batchSendOther).replace(/\d+/, selected.length)
    send.disabled = checked.length === 0 || selected.length === 0
  }

  // Une page arrive ou se fusionne : les cases et le bandeau reprennent l'état de la sélection.
  redraw() {
    this.render()
  }

  render() {
    const ids = this.selected()
    let foundTitle = false
    document.querySelectorAll("[data-batch-choice]").forEach((box) => {
      const item = ids.find(({ id }) => id === box.dataset.batchChoice)
      if (item && !item.title) {
        item.title = box.dataset.batchTitle
        foundTitle = true
      }
      box.setAttribute("aria-checked", String(Boolean(item)))
      box.textContent = item ? box.dataset.batchChosenLabel : box.dataset.batchChooseLabel
    })
    if (foundTitle) this.save()
    this.selectionTarget.hidden = ids.length === 0
    this.countTarget.textContent = ids.length === 0 ? "" : (ids.length === 1 ? this.oneValue : this.otherValue).replace(/\d+/, ids.length)
    this.element.hidden = ids.length === 0 && !this.hasMessage()
  }

  hasMessage() {
    return this.hasStatusTarget && !this.statusTarget.hidden && this.statusTarget.textContent.trim() !== ""
  }

  selected() {
    if (!this.ids) this.ids = this.load()
    return this.ids
  }

  load() {
    try {
      const stored = JSON.parse(localStorage.getItem(this.keyValue))
      if (!Array.isArray(stored)) return []
      const items = stored.map((item) => typeof item === "string" ? { id: item, title: "" } : item)
      const valid = items.filter((item) => typeof item?.id === "string" && typeof item.title === "string")
      return [...new Map(valid.map((item) => [item.id, item])).values()].slice(0, this.maxValue)
    } catch {
      return []
    }
  }

  save() {
    try {
      if (this.ids.length === 0) localStorage.removeItem(this.keyValue)
      else localStorage.setItem(this.keyValue, JSON.stringify(this.ids))
    } catch {
      // Stockage refusé : la sélection reste dans la page.
    }
  }
}
