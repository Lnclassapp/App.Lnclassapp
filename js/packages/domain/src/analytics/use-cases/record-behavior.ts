import { Grading } from "../../assessment/entities/grading.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, success } from "../../shared/result.ts"
import { Door } from "../entities/door.ts"
import { Event, type EventName, type EventProperties } from "../entities/event.ts"
import { StudyRoomFact } from "../entities/study-room-fact.ts"
import type { RecordBehaviorPolicy } from "../policies/record-behavior-policy.ts"
import type { EventLogPort } from "../ports/event-log-port.ts"

const MEDALS: readonly string[] = Grading.BADGE_ORDER
/** Écrans d'où l'on demande de l'aide (nom de route fermé, jamais un chemin d'URL) ; other pour un écran sans nom propre. */
const HELP_SCREENS = [
  "student_home",
  "student_classroom",
  "lesson",
  "exercise",
  "exercise_result",
  "study_room",
  "teacher_home",
  "school_admin_home",
  "team_home",
  "account",
  "other",
] as const
/** Écrans vides mesurés : « Ma classe » sans devoir, sans notion à revoir, sans cours ni exercice traité. */
const EMPTY_SCREENS = ["student_classroom"] as const

type Fact = { name: EventName; actor: Actor; properties: EventProperties; dedupKey: string | null; classroomId?: number | null }

const invalid = (field: string): Failure => failure("invalid", { [field]: ["inclusion"] })
const isInteger = (value: unknown): value is number => Number.isInteger(value)

/** Les faits de comportement, sur le compte de l'acteur, valeurs fermées : une valeur libre est refusée sans écriture. */
export class RecordBehavior {
  static readonly MEDALS = MEDALS
  static readonly HELP_SCREENS = HELP_SCREENS
  static readonly EMPTY_SCREENS = EMPTY_SCREENS

  readonly #eventLog: EventLogPort
  readonly #policy: RecordBehaviorPolicy
  readonly #clock: Clock

  constructor({ eventLog, policy, clock }: { eventLog: EventLogPort; policy: RecordBehaviorPolicy; clock: Clock }) {
    this.#eventLog = eventLog
    this.#policy = policy
    this.#clock = clock
  }

  /** Ouverture du corrigé de sa propre copie : l'élève seul, une fois par copie. medal : bronze, silver, gold, diamond ou null. */
  async correctionOpened(input: {
    actor: Actor | null
    sessionPublicId: string
    exerciseId: unknown
    medal: string | null
    classroomId?: number | null
  }): Promise<Result<true>> {
    const { sessionPublicId, exerciseId, medal, classroomId = null } = input
    const writer = this.#studentWriter(input.actor)
    if (!writer.ok) return writer
    if (medal !== null && !MEDALS.includes(medal)) return invalid("medal")
    if (!isInteger(exerciseId)) return invalid("exercise_id")

    const properties = { exercise_id: exerciseId, medal }
    return this.#write({ name: "correction_opened", actor: writer.value, properties, dedupKey: `corr:${sessionPublicId}`, classroomId })
  }

  /** « Besoin d'aide ? » : tous les rôles ; chaque demande compte (pas de clé d'unicité). */
  async helpRequested({ actor, screen }: { actor: Actor | null; screen: unknown }): Promise<Result<true>> {
    const writer = this.#writer(actor)
    if (!writer.ok) return writer
    const known = HELP_SCREENS.find((candidate) => candidate === screen)
    if (!known) return invalid("screen")

    return this.#write({ name: "help_requested", actor: writer.value, properties: { screen: known }, dedupKey: null })
  }

  /** Intérêt pour une porte « Bientôt disponible » : une fois par compte et par porte. */
  async featureInterest({ actor, feature }: { actor: Actor | null; feature: unknown }): Promise<Result<true>> {
    const writer = this.#writer(actor)
    if (!writer.ok) return writer
    if (!Door.isValid(feature)) return invalid("feature")

    const dedupKey = `interest:${writer.value.userId}:${feature}`
    return this.#write({ name: "feature_interest", actor: writer.value, properties: { feature }, dedupKey })
  }

  /** Écran vide servi : une fois par compte, écran et jour. */
  async emptyStateSeen({ actor, screen }: { actor: Actor | null; screen: unknown }): Promise<Result<true>> {
    const writer = this.#writer(actor)
    if (!writer.ok) return writer
    const known = EMPTY_SCREENS.find((candidate) => candidate === screen)
    if (!known) return invalid("screen")

    const dedupKey = `empty:${writer.value.userId}:${known}:${this.#today}`
    return this.#write({ name: "empty_state_seen", actor: writer.value, properties: { screen: known }, dedupKey })
  }

  /** Paquet de corrigé remis pour une copie hors ligne : l'élève seul, une fois par exercice et par jour. */
  async offlineCopyDownloaded({ actor, exerciseId }: { actor: Actor | null; exerciseId: unknown }): Promise<Result<true>> {
    const writer = this.#studentWriter(actor)
    if (!writer.ok) return writer
    if (!isInteger(exerciseId)) return invalid("exercise_id")

    const dedupKey = `offdl:${writer.value.userId}:${exerciseId}:${this.#today}`
    return this.#write({ name: "offline_copy_downloaded", actor: writer.value, properties: { exercise_id: exerciseId }, dedupKey })
  }

  /** Un élève entre dans une salle de révision : une fois par salle et par membre. size : membres, au moins 1. */
  async studyRoomJoined(input: { actor: Actor | null; roomId: number; kind: unknown; size: unknown }): Promise<Result<true>> {
    const { roomId, size } = input
    const writer = this.#studentWriter(input.actor)
    if (!writer.ok) return writer
    const kind = StudyRoomFact.KINDS.find((candidate) => candidate === input.kind)
    if (!kind) return invalid("kind")
    if (!isInteger(size) || size < 1) return invalid("size")

    const { userId, schoolId } = writer.value
    const dedupKey = `srjoin:${kind}:${roomId}:${userId}`
    const event = StudyRoomFact.event({ name: "study_room_joined", userId, schoolId, kind, size, at: this.#clock.now(), dedupKey })
    await this.#eventLog.record({ event })
    return success(true)
  }

  /** L'acteur, s'il peut écrire un fait. */
  #writer(actor: Actor | null): Result<Actor> {
    const allowed = this.#policy.call({ actor })
    if (!allowed.ok) return allowed
    return actor ? success(actor) : failure("forbidden")
  }

  #studentWriter(actor: Actor | null): Result<Actor> {
    const writer = this.#writer(actor)
    return writer.ok && !writer.value.isStudent ? failure("forbidden") : writer
  }

  get #today(): string {
    return toCalendarDate(this.#clock.now())
  }

  /** Le résultat du journal n'est pas une erreur : un échec est déjà signalé par l'adaptateur, le geste continue. */
  async #write({ name, actor, properties, dedupKey, classroomId = null }: Fact): Promise<Result<true>> {
    const { userId, role, schoolId } = actor
    const event = new Event({ name, userId, role, schoolId, classroomId, occurredAt: this.#clock.now(), dedupKey, properties })
    await this.#eventLog.record({ event })
    return success(true)
  }
}
