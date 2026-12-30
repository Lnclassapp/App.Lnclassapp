import type { Event } from "../../src/analytics/entities/event.ts"
import type { UserUsage } from "../../src/analytics/entities/user-usage.ts"
import type { EventLogPort } from "../../src/analytics/ports/event-log-port.ts"
import { Actor } from "../../src/identity/entities/actor.ts"

/** Journal en mémoire : ignore un doublon (name, dedupKey) comme le repository ; failNext simule un échec d'écriture. */
export class FakeEventLog implements EventLogPort {
  readonly events: Event[] = []
  #failing = false

  failNext(): void {
    this.#failing = true
  }

  async record({ event }: { event: Event }): Promise<boolean> {
    if (this.#failing) {
      this.#failing = false
      return false
    }
    this.#write(event)
    return true
  }

  async recordMany({ events }: { events: readonly Event[] }): Promise<number> {
    return events.filter((event) => this.#write(event)).length
  }

  named(name: string): Event[] {
    return this.events.filter((event) => event.name === name)
  }

  /** L'unique événement écrit sous ce nom. */
  sole(name: string): Event {
    const [event, ...others] = this.named(name)
    if (!event || others.length > 0) throw new Error(`un seul ${name} attendu : ${this.named(name).length}`)
    return event
  }

  #write(event: Event): boolean {
    if (event.dedupKey !== null && this.named(event.name).some(({ dedupKey }) => dedupKey === event.dedupKey)) return false
    this.events.push(event)
    return true
  }
}

export const student = new Actor({ userId: 7, role: "student", schoolId: 3 })
export const teacher = new Actor({ userId: 8, role: "teacher", schoolId: 3 })
export const director = new Actor({ userId: 9, role: "school_admin", schoolId: 3 })
export const team = new Actor({ userId: 1, role: "team", teamRole: "admin" })

export const usage = (id: number, publicId = `USR${id}`): UserUsage => ({
  publicId,
  userId: id,
  firstName: `P${id}`,
  lastName: "N",
  role: "student",
  contact: "0100000000",
  schoolName: null,
  classroomName: null,
  otherSchoolsCount: 0,
  signedUpOn: "2026-01-01",
  lastActiveOn: null,
  lastActiveBeyondWindow: false,
  activeDays30: 0,
  exercisesCompleted: 0,
  seconds7: null,
  seconds30: null,
  app: null,
  originSource: null,
  originCampaign: null,
  interviewState: "none",
})

/** Les entiers de from à to compris. */
export const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index)
