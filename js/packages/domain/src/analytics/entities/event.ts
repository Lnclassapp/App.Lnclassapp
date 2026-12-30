import { type CalendarDate, toCalendarDate } from "../../shared/calendar-date.ts"

const REVISION_CONTEXT = ["campaign_id", "notion_id", "journey_id", "source", "campaign", "publication"] as const
const REVISION_EVENTS = [
  "revision_sheet_opened",
  "notion_practice_started",
  "notion_practice_completed",
  "revision_contact_submitted",
  "revision_pdf_requested",
  "whatsapp_group_clicked",
] as const
const STUDY_ROOM_PROPERTIES = ["kind", "size"] as const
const ANNOUNCEMENT_PROPERTIES = ["audience", "has_audio"] as const

/** Nom → propriétés autorisées. Liste fermée : un nouveau fait demande une décision et une migration du CHECK. */
const ALLOWED_PROPERTIES = {
  visit_landed: ["page", ...REVISION_CONTEXT],
  signup_started: ["source", "flow"],
  signup_completed: ["source", "campaign", "flow"],
  classroom_joined: ["source"],
  login_succeeded: ["kind"],
  lesson_read: ["course_id", "level"],
  exercise_started: ["exercise_id", "assigned", "kind"],
  exercise_completed: ["exercise_id", "medal", "score", "duration_s", "assigned"],
  class_created: ["level"],
  assignment_created: ["exercises"],
  active_day: [],
  app_opened: ["channel"],
  pwa_installed: ["platform"],
  push_sent: ["motive"],
  push_opened: ["motive"],
  share_clicked: ["channel"],
  invite_opened: ["kind"],
  referral_signup: ["source", "inviter_role"],
  card_activated: ["price_xof"],
  card_cancelled: ["price_xof"],
  remittance_recorded: ["amount_xof"],
  revision_sheet_opened: REVISION_CONTEXT,
  notion_practice_started: [...REVISION_CONTEXT, "attempt_id"],
  notion_practice_completed: [...REVISION_CONTEXT, "attempt_id"],
  revision_contact_submitted: REVISION_CONTEXT,
  revision_pdf_requested: REVISION_CONTEXT,
  whatsapp_group_clicked: [...REVISION_CONTEXT, "placement", "destination_id"],
  // ADR-0154 §4.1 (vague 1) : jamais d'URL de destination, de nom d'élève ni de texte saisi.
  followup_viewed: ["object", "assignment_id"],
  reminder_sent: ["assignment_id", "count", "channel"],
  class_link_shared: ["channel", "kind"],
  school_joined: ["via"],
  exercise_abandoned: ["exercise_id", "answered", "assigned"],
  // ADR-0154 §4.2 (vague 2) : élèves compris.
  correction_opened: ["exercise_id", "medal"],
  remediation_assigned: ["exercise_id", "classroom_id"],
  study_room_created: STUDY_ROOM_PROPERTIES,
  study_room_joined: STUDY_ROOM_PROPERTIES,
  study_room_session_completed: STUDY_ROOM_PROPERTIES,
  study_room_reported: STUDY_ROOM_PROPERTIES,
  announcement_published: ANNOUNCEMENT_PROPERTIES,
  announcement_viewed: ANNOUNCEMENT_PROPERTIES,
  offline_copy_downloaded: ["exercise_id"],
  offline_copy_synced: ["exercise_id"],
  push_opted_out: ["motive"],
  pin_reset_requested: ["channel"],
  pin_reset_completed: ["channel"],
  help_requested: ["screen"],
  feature_interest: ["feature"],
  empty_state_seen: ["screen"],
} as const satisfies Record<string, readonly string[]>

export type EventName = keyof typeof ALLOWED_PROPERTIES
export type EventPropertyValue = string | number | boolean | null
export type EventProperties = Readonly<Record<string, EventPropertyValue>>

const ROLES = ["student", "teacher", "school_admin", "team"] as const
export type EventRole = (typeof ROLES)[number]

export type EventInput = {
  name: EventName
  occurredAt: Date
  userId?: number | null
  visitorId?: string | null
  role?: EventRole | null
  schoolId?: number | null
  classroomId?: number | null
  properties?: EventProperties
  dedupKey?: string | null
  backfilled?: boolean
}

type AccountFact = { userId: number; role: EventRole; schoolId: number | null; at: Date; classroomId?: number | null }

const isScalar = (value: unknown): boolean => value === null || ["string", "number", "boolean"].includes(typeof value)

/** Le JSON de Rails écrit <, > et & en six caractères (\u003c) : ils comptent dans la limite. */
const railsJsonBytes = (properties: EventProperties): number =>
  Buffer.byteLength(JSON.stringify(properties).replace(/[<>&]/g, "\\u0000"), "utf8")

/** Fait d'usage du journal analytics_events ; une valeur hors contrat est une faute de l'appelant et lève. */
export class Event {
  static readonly ROLES = ROLES
  static readonly MAX_PROPERTIES_BYTES = 1024
  static readonly MAX_DEDUP_KEY = 80
  static readonly REVISION_CONTEXT = REVISION_CONTEXT
  static readonly REVISION_EVENTS = REVISION_EVENTS
  static readonly ALLOWED_PROPERTIES: Readonly<Record<EventName, readonly string[]>> = ALLOWED_PROPERTIES
  static readonly NAMES = Object.keys(ALLOWED_PROPERTIES) as readonly EventName[]
  /** Jamais dans le journal : identité, contact, code, réseau, texte d'élève. */
  static readonly FORBIDDEN_PROPERTIES: readonly string[] = [
    "phone",
    "number",
    "name",
    "first_name",
    "last_name",
    "email",
    "code",
    "card_code",
    "invitation_code",
    "pin",
    "ip",
    "ip_address",
    "user_agent",
    "answer",
    "text",
  ]

  readonly name: EventName
  readonly userId: number | null
  readonly visitorId: string | null
  readonly role: EventRole | null
  readonly schoolId: number | null
  readonly classroomId: number | null
  readonly occurredAt: Date
  readonly occurredOn: CalendarDate
  readonly properties: EventProperties
  readonly dedupKey: string | null
  readonly backfilled: boolean

  static activeDay({ userId, role, schoolId, at, classroomId = null }: AccountFact): Event {
    const dedupKey = `active:${userId}:${toCalendarDate(at)}`
    return new Event({ name: "active_day", userId, role, schoolId, classroomId, occurredAt: at, dedupKey })
  }

  /** ADR-0154 §4.1 : un partage de lien (classe ou établissement), une fois par canal et par jour. */
  static linkShared({
    userId,
    role,
    schoolId,
    kind,
    channel,
    at,
    classroomId = null,
  }: AccountFact & { kind: string; channel: string }): Event {
    const dedupKey = `share:${userId}:${kind}:${channel}:${toCalendarDate(at)}`
    const properties = { kind, channel }
    return new Event({ name: "class_link_shared", userId, role, schoolId, classroomId, occurredAt: at, dedupKey, properties })
  }

  constructor(input: EventInput) {
    const { name, occurredAt, role = null, dedupKey = null } = input
    if (!Object.hasOwn(ALLOWED_PROPERTIES, name)) throw new Error(`événement analytics inconnu : ${name}`)
    if (!(occurredAt instanceof Date)) throw new Error(`occurred_at doit être une date et heure : ${occurredAt}`)
    if (role !== null && !ROLES.includes(role)) throw new Error(`rôle analytics inconnu : ${role}`)
    if (dedupKey !== null && [...dedupKey].length > Event.MAX_DEDUP_KEY)
      throw new Error(`dedup_key de plus de ${Event.MAX_DEDUP_KEY} caractères`)

    this.name = name
    this.userId = input.userId ?? null
    this.visitorId = input.visitorId ?? null
    this.role = role
    this.schoolId = input.schoolId ?? null
    this.classroomId = input.classroomId ?? null
    this.occurredAt = occurredAt
    this.occurredOn = toCalendarDate(occurredAt) // Abidjan = UTC+0, sans heure d'été
    this.properties = Event.#validated(name, input.properties ?? {})
    this.dedupKey = dedupKey
    this.backfilled = input.backfilled ?? false
    Object.freeze(this)
  }

  static #validated(name: EventName, properties: EventProperties): EventProperties {
    const keys = Object.keys(properties)
    const forbidden = keys.filter((key) => Event.FORBIDDEN_PROPERTIES.includes(key))
    if (forbidden.length > 0) throw new Error(`propriété interdite dans ${name} : ${forbidden.join(", ")}`)

    const unknown = keys.filter((key) => !Event.ALLOWED_PROPERTIES[name].includes(key))
    if (unknown.length > 0) throw new Error(`propriété non autorisée pour ${name} : ${unknown.join(", ")}`)

    for (const [key, value] of Object.entries(properties)) {
      if (!isScalar(value)) throw new Error(`valeur non scalaire pour ${key} dans ${name}`)
    }
    if (railsJsonBytes(properties) > Event.MAX_PROPERTIES_BYTES)
      throw new Error(`propriétés de ${name} au-delà de ${Event.MAX_PROPERTIES_BYTES} octets`)

    return Object.freeze({ ...properties })
  }
}
