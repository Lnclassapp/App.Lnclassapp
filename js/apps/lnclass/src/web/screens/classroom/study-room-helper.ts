import type { StudyRoomAnswer, StudyRoomQuestion } from "#contracts/classroom/study-room-copies.ts"
import type { StudyRoomKind, StudyRoomPreviewModel } from "#contracts/classroom/study-rooms.ts"
import activity from "#i18n/generated/study_room_activity.ts"
import composition from "#i18n/generated/study_room_composition.ts"
import { l, numberWithPrecision, scope, toDate } from "#i18n/index.ts"

const t = scope(activity, "study_rooms")
const units = scope(composition, "classroom.study_room_copies.show")
const DAY_MS = 86_400_000

export const STUDY_ROOMS_PATH = "/salle-de-revision"
export const JOIN_STUDY_ROOM_PATH = `${STUDY_ROOMS_PATH}/rejoindre`
export const studyRoomPath = (kind: StudyRoomKind, publicId: string): string => `${STUDY_ROOMS_PATH}/${kind}/${publicId}`
export const studyRoomSessionPath = (room: { kind: StudyRoomKind; publicId: string }, publicId: string): string =>
  `${studyRoomPath(room.kind, room.publicId)}/seances/${publicId}`
/** Le brouillon d'une copie sur l'appareil, propre à chaque compte (`offlineKey` de la coque) ; l'écran d'une séance terminée le relit. */
export const studyRoomDraftKey = (sessionPublicId: string, offlineKey: string | null): string =>
  `lnclass:study-room:${sessionPublicId}:${offlineKey ?? ""}`

/** L'heure aujourd'hui, « hier », sinon la date. À écrire avec `suppressHydrationWarning` : une page gardée peut dater de la veille. */
export function studyRoomTime(at: string, now = new Date()): string {
  const day = (moment: Date) => Math.floor(moment.getTime() / DAY_MS)
  const age = day(now) - day(toDate(at))
  return age === 0 ? l(at, "%H:%M") : age === 1 ? t(".yesterday") : l(at, "%d/%m")
}

/** « Bintou : on révise… » ou « Fractions · 10 déc. 15h00 ». */
export const studyRoomPreview = (preview: StudyRoomPreviewModel): string =>
  preview.type === "post" ? `${preview.author} : ${preview.excerpt}` : `${preview.title} · ${l(preview.at, "short")}`

/** Les mots d'un décompte ; `%{count}` y reste à remplacer. */
const keep = { count: "%{count}" }
export const STUDY_ROOM_DURATION_LABELS = {
  hours: units(".hours", keep),
  minutes: units(".minutes", keep),
  seconds: units(".seconds", keep),
} as const

/** « 1 h 05 min », « 12 min 05 s », « 40 s ». */
export function studyRoomDuration(seconds: number): string {
  const total = Math.max(Math.ceil(seconds), 0)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  const word = (unit: keyof typeof STUDY_ROOM_DURATION_LABELS, count: number, padded = false) =>
    STUDY_ROOM_DURATION_LABELS[unit].replace("%{count}", padded ? String(count).padStart(2, "0") : String(count))
  if (hours > 0) return `${word("hours", hours)} ${word("minutes", minutes, true)}`
  if (minutes > 0) return `${word("minutes", minutes)} ${word("seconds", rest, true)}`
  return word("seconds", rest)
}

/** « 6,5 », « 8 ». */
export const studyRoomNumber = (value: number): string =>
  numberWithPrecision(value, { precision: 2, separator: ",", stripInsignificantZeros: true })

/** La réponse d'un élève en texte lisible, jamais la correction ; null sans réponse. */
export function studyRoomAnswerText(
  question: Partial<Pick<StudyRoomQuestion, "options" | "choices" | "blankOptions">>,
  value: StudyRoomAnswer | null | undefined,
): string | null {
  if (value === null || value === undefined) return null
  const known = [...(question.options ?? []), ...(question.choices ?? []), ...(question.blankOptions ?? []).flat()]
  const texts = new Map(known.map(({ id, text }) => [id, text]))
  const read = (id: string) => texts.get(id) ?? id
  if (typeof value === "string") return value.trim() === "" ? null : read(value)
  const parts = isList(value)
    ? value.map(read).filter((text) => text.trim() !== "")
    : Object.entries(value).map(([id, answer]) => `${read(id)} → ${read(answer)}`)
  return parts.join(" · ") || null
}
const isList = (value: StudyRoomAnswer): value is readonly string[] => Array.isArray(value)
