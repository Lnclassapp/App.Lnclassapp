// ⚡ FRONT · classroom/study_room_copy_controller — la copie d'une séance : sauvegarde, brouillon sur l'appareil, minuterie, rappel
// Rôle : enregistre la copie après chaque saisie (version croissante), la garde sur l'appareil quand le réseau manque et la renvoie au retour ; décompte le temps du serveur ; à la sortie d'écran de 2 s ou plus, affiche un rappel sans rien bloquer
// ADR  : 0153 · UDR : 0197 (Composition, Retours d'interface) · sans JavaScript, le formulaire s'envoie en PATCH classique
import { Controller } from "@hotwired/stimulus"
import { formatDuration } from "../../classroom/duration.js"

const DEBOUNCE = 600
const AWAY_MIN = 2000
const REMINDER_VISIBLE = 10000
const MAX_RESENDS = 3

export default class extends Controller {
  static targets = [ "form", "status", "reminder", "reminderText", "timer", "progress", "question" ]
  static values = {
    remaining: Number, revision: Number, url: String, sessionUrl: String, storageKey: String,
    savedText: String, savingText: String, deviceText: String, removedText: String, rejectedText: String, closingText: String, reminderTemplate: String, progressTemplate: String,
    hours: String, minutes: String, secondsLabel: String
  }

  connect() {
    this.revision = this.revisionValue
    this.deadline = performance.now() + this.remainingValue * 1000
    this.hiddenAt = null
    this.leaving = false
    this.acked = JSON.stringify(this.entries())
    this.restoreDraft()
    this.updateProgress()
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
    this.onVisibility = () => this.visibilityChanged()
    this.onOnline = () => this.flush()
    document.addEventListener("visibilitychange", this.onVisibility)
    window.addEventListener("online", this.onOnline)
  }

  disconnect() {
    clearInterval(this.timer)
    clearTimeout(this.pending)
    document.removeEventListener("visibilitychange", this.onVisibility)
    window.removeEventListener("online", this.onOnline)
  }

  // Un lien du sujet ou un document qu'on ouvre depuis la copie n'est pas une sortie à signaler (ADR-0153).
  allowLeave(event) { if (event.target.closest("a[href]")) this.allowed = true }

  changed() {
    this.updateProgress()
    this.setStatus(this.savingTextValue)
    clearTimeout(this.pending)
    this.pending = setTimeout(() => this.save(), DEBOUNCE)
  }

  // « Enregistrer » : le même envoi, sans recharger l'écran.
  submit(event) {
    event.preventDefault()
    clearTimeout(this.pending)
    this.save()
  }

  entries() {
    const entries = []
    new FormData(this.formTarget).forEach((value, name) => { if (name.startsWith("answers[")) entries.push([ name, String(value) ]) })
    return entries
  }

  async save() {
    this.revision += 1
    const entries = this.entries()
    this.writeDraft(entries, true)
    if (!navigator.onLine) return this.setStatus(this.deviceTextValue)

    await this.send(entries, this.revision)
  }

  // Un seul envoi à la fois en pratique : la version la plus récente gagne côté serveur, une ancienne n'écrase rien.
  // Si le serveur ignore la version (stored: false) alors que le contenu diffère de ce qu'il a reçu, on reprend sa version et on renvoie la suivante :
  // « enregistré » n'est affiché que lorsque le serveur a vraiment pris le contenu.
  async send(entries, revision, attempt = 0) {
    const body = new URLSearchParams([ ...entries, [ "revision", String(revision) ] ])
    try {
      const response = await fetch(this.urlValue, {
        method: "PATCH", body, credentials: "same-origin",
        headers: { Accept: "application/json", "X-CSRF-Token": document.querySelector("meta[name=csrf-token]")?.content || "" }
      })
      if (response.status === 409) return this.finish()
      if (response.status === 403) return this.removed()
      if (response.status === 404 || response.status === 422) return this.rejected(entries)
      if (!response.ok) return this.setStatus(this.deviceTextValue)

      const data = await response.json()
      this.deadline = performance.now() + data.remaining * 1000
      const key = JSON.stringify(entries)
      if (data.stored === false && key !== this.acked) return this.resend(entries, data, attempt)

      this.acked = key
      if (data.revision >= this.revision) this.writeDraft(entries, false)
      this.setStatus(this.savedTextValue)
    } catch {
      this.setStatus(this.deviceTextValue)
    }
  }

  resend(entries, data, attempt) {
    if (attempt >= MAX_RESENDS) return this.setStatus(this.deviceTextValue)

    this.revision = data.revision + 1
    this.writeDraft(entries, true)
    return this.send(entries, this.revision, attempt + 1)
  }

  // Refus définitif (copie invalide ou accès disparu) : on le dit, et on ne garde pas le brouillon à renvoyer.
  rejected(entries) {
    this.writeDraft(entries, false)
    this.setStatus(this.rejectedTextValue)
  }

  flush() {
    const draft = this.readDraft()
    if (draft?.unsynced && draft.revision >= this.revision) this.send(draft.entries, draft.revision)
  }

  visibilityChanged() {
    if (document.visibilityState === "hidden") {
      this.hiddenAt = this.allowed ? null : Date.now()
      this.allowed = false
      return
    }
    const away = this.hiddenAt ? Date.now() - this.hiddenAt : 0
    this.hiddenAt = null
    if (away >= AWAY_MIN) this.remind()
    this.resync()
  }

  remind() {
    const left = Math.max(0, (this.deadline - performance.now()) / 1000)
    this.reminderTextTarget.textContent = this.reminderTemplateValue.replace("%{time}", this.format(left))
    this.reminderTarget.hidden = false
    clearTimeout(this.reminderTimer)
    this.reminderTimer = setTimeout(() => this.dismissReminder(), REMINDER_VISIBLE)
  }

  dismissReminder() { this.reminderTarget.hidden = true }

  // Au retour, le serveur redit l'heure et la dernière version reçue ; l'envoi de la version courante est sans effet si elle est déjà là.
  async resync() {
    const entries = this.entries()
    if (navigator.onLine) await this.send(entries, this.revision)
  }

  tick() {
    const left = Math.max(0, (this.deadline - performance.now()) / 1000)
    this.timerTarget.textContent = this.format(left)
    if (left <= 0 && !this.leaving) this.finish()
  }

  format(seconds) { return formatDuration(seconds, { hours: this.hoursValue, minutes: this.minutesValue, seconds: this.secondsLabelValue }) }

  finish() {
    this.leaving = true
    clearInterval(this.timer)
    this.setStatus(this.closingTextValue)
    window.location.assign(this.sessionUrlValue)
  }

  removed() {
    this.leaving = true
    clearInterval(this.timer)
    this.setStatus(this.removedTextValue)
    window.location.assign(this.sessionUrlValue)
  }

  updateProgress() {
    const total = this.questionTargets.length
    const done = this.questionTargets.filter((question) => this.answered(question)).length
    this.progressTarget.textContent = this.progressTemplateValue.replace("%{done}", done).replace("%{total}", total)
  }

  answered(question) {
    return Array.from(question.querySelectorAll("input, textarea, select")).some((field) => {
      if (field.type === "checkbox" || field.type === "radio") return field.checked
      return field.value.trim() !== ""
    })
  }

  setStatus(text) { this.statusTarget.textContent = text }

  // Le brouillon : les champs tels que le serveur les reçoit, avec la version et ce qui n'est pas encore parti.
  writeDraft(entries, unsynced) {
    try { localStorage.setItem(this.storageKeyValue, JSON.stringify({ revision: this.revision, entries, unsynced })) } catch { /* stockage plein ou refusé : la copie reste en ligne */ }
  }

  readDraft() {
    try { return JSON.parse(localStorage.getItem(this.storageKeyValue)) } catch { return null }
  }

  restoreDraft() {
    const draft = this.readDraft()
    if (!draft?.unsynced || draft.revision <= this.revision) return

    this.fill(draft.entries)
    this.revision = draft.revision
    this.setStatus(this.deviceTextValue)
    if (navigator.onLine) this.flush()
  }

  fill(entries) {
    const used = {}
    this.formTarget.querySelectorAll("input, textarea, select").forEach((field) => {
      if (!field.name.startsWith("answers[")) return
      const values = entries.filter(([ name ]) => name === field.name).map(([ , value ]) => value)
      if (field.type === "checkbox" || field.type === "radio") return (field.checked = values.includes(field.value))

      used[field.name] = used[field.name] || 0
      field.value = values[used[field.name]++] ?? ""
    })
  }
}
