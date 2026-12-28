export type StudyRoomWindowState = "waiting" | "running" | "closed"

/** La fenêtre d'une séance, startsAt <= heure < endsAt : une seule définition pour l'écriture, la lecture et la clôture (ADR-0153). */
export class StudyRoomWindow {
  readonly startsAt: Date
  readonly endsAt: Date

  constructor({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }) {
    this.startsAt = startsAt
    this.endsAt = endsAt
  }

  state(at: Date): StudyRoomWindowState {
    if (at < this.startsAt) return "waiting"
    return at < this.endsAt ? "running" : "closed"
  }

  isOpen(at: Date): boolean {
    return this.state(at) === "running"
  }

  /** Secondes restantes, arrondies vers le haut. */
  remaining(at: Date): number {
    return secondsUntil(this.endsAt, at)
  }

  untilStart(at: Date): number {
    return secondsUntil(this.startsAt, at)
  }
}

const secondsUntil = (target: Date, at: Date): number => Math.max(Math.ceil((target.getTime() - at.getTime()) / 1000), 0)
