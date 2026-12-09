// ⚡ FRONT · classroom/study_room_countdown_controller — le compte à rebours de l'écran d'attente
// Rôle : affiche le temps avant l'ouverture du sujet (secondes données par le serveur, pas l'horloge du téléphone) et recharge l'écran à zéro pour qu'il passe sur la composition
// ADR  : 0153 · UDR : 0197 (Attente) · sans JavaScript, la ligne « Le sujet s'ouvre à HH:MM » reste lisible
import { Controller } from "@hotwired/stimulus"
import { formatDuration } from "../../classroom/duration"

export default class extends Controller {
  static targets = [ "display" ]
  static values = { seconds: Number, hours: String, minutes: String, secondsLabel: String }

  connect() {
    this.deadline = performance.now() + this.secondsValue * 1000
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  disconnect() { clearInterval(this.timer) }

  tick() {
    const left = Math.max(0, (this.deadline - performance.now()) / 1000)
    this.displayTarget.textContent = formatDuration(left, { hours: this.hoursValue, minutes: this.minutesValue, seconds: this.secondsLabelValue })
    if (left <= 0) {
      clearInterval(this.timer)
      window.location.reload()
    }
  }
}
