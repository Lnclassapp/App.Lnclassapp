import { Event, type EventRole } from "./event.ts"

const NAMES = ["study_room_created", "study_room_joined", "study_room_session_completed", "study_room_reported"] as const
export type StudyRoomFactName = (typeof NAMES)[number]
/** Salle de la classe (officielle) ou salle privée d'un élève ; la salle d'un enseignant invité n'écrit rien. */
const KINDS = ["classroom", "private"] as const
export type StudyRoomFactKind = (typeof KINDS)[number]

type StudyRoomFactInput = {
  name: StudyRoomFactName
  userId: number
  schoolId: number | null
  kind: StudyRoomFactKind
  at: Date
  dedupKey: string | null
  classroomId?: number | null
  size?: number | null
  role?: EventRole
}

/** Un fait d'usage des Révisions : genre de salle fermé, taille entière, jamais de nom ni de texte. */
export const StudyRoomFact = {
  NAMES,
  KINDS,

  /** size : nombre de membres, absent pour un signalement. Une valeur hors liste lève : un appelant fautif n'écrit pas de valeur libre. */
  event(input: StudyRoomFactInput): Event {
    const { name, userId, schoolId, kind, at, dedupKey, classroomId = null, size = null, role = "student" } = input
    if (!NAMES.includes(name)) throw new Error(`fait des Révisions inconnu : ${name}`)
    if (!KINDS.includes(kind)) throw new Error(`genre de salle inconnu : ${kind}`)
    if (size !== null && !(Number.isInteger(size) && size >= 1)) throw new Error(`taille de salle invalide : ${size}`)

    const properties = size === null ? { kind } : { kind, size }
    return new Event({ name, userId, role, schoolId, classroomId, occurredAt: at, dedupKey, properties })
  },
}
