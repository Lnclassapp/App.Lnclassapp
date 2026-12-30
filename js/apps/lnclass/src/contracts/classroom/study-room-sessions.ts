import { z } from "zod"
import type { StudyRoomAnswers, StudyRoomQuestion, StudyRoomRef } from "./study-room-copies.ts"
import type { StudyRoomHeader } from "./study-rooms.ts"

type NamedRoom = StudyRoomRef & { name: string }

/** open : « Participer » ; enrolled : « Inscrit » ; none : un chevron. */
export type StudyRoomSessionRowState = "open" | "enrolled" | "none"
export type StudyRoomSessionRowModel = { publicId: string; title: string; startsAt: string; state: StudyRoomSessionRowState }
export type StudyRoomSessionsModel = {
  room: StudyRoomHeader
  /** L'heure du serveur, d'où se compte le temps restant. */
  now: string
  running: { publicId: string; title: string; endsAt: string }[]
  upcoming: StudyRoomSessionRowModel[]
  finished: StudyRoomSessionRowModel[]
}

type LessonCourse = { slug: string; name: string }
export type StudyRoomLessonSheet = { domId: string; kind: "interros" | "devoirs"; number: number; title: string | null }
export type StudyRoomSessionForm = {
  step: "form"
  canPickLesson: boolean
  /** La feuille choisie ; null : un sujet libre. */
  source: { courseSlug: string; sheet: string; title: string | null; exercises: { publicId: string; title: string }[] } | null
  values: { title: string; instructions: string; startsAt: string; endsAt: string; exercisePublicId: string }
}
/** « Depuis un cours » : le cours, puis la fiche, avant le formulaire. */
export type NewStudyRoomSessionModel = { room: NamedRoom } & (
  | { step: "course"; courses: LessonCourse[] }
  | { step: "sheet"; course: LessonCourse; sheets: StudyRoomLessonSheet[] }
  | StudyRoomSessionForm
)

export type StudyRoomSessionModel = {
  room: NamedRoom
  publicId: string
  title: string
  instructions: string
  state: "waiting" | "running" | "closed"
  startsAt: string
  endsAt: string
  /** Secondes avant l'ouverture, à l'heure du serveur. */
  untilStart: number
  lesson: { name: string; exercisesCount: number } | null
  participation: "joined" | "removed" | null
  canJoin: boolean
  /** Le bouton de composition ; `late` : commencée depuis plus d'une minute, avec les secondes qui restent. */
  compose: { kind: "compose" | "resume" } | { kind: "late"; remaining: number } | null
  resultsOpen: boolean
  retentionOver: boolean
  /** La copie retenue d'un participant, séance terminée ; `copy` null : aucune copie. */
  retained: { copy: { questions: StudyRoomRetainedQuestion[]; answers: StudyRoomAnswers } | null; railsDraftKey: string } | null
  /** Pour un professeur de la classe seulement. */
  participants: { publicId: string; name: string }[]
}
export type StudyRoomRetainedQuestion = Pick<StudyRoomQuestion, "key" | "prompt" | "options" | "choices" | "blankOptions">

/** Une valeur d'une autre forme vaut absente, comme `permit`. */
const text = z.string().default("").catch("")
const input = { title: text, instructions: text, starts_at: text, ends_at: text, course_slug: text, sheet: text, exercise_public_id: text }
const question = z.object({ type: text, prompt: text, details: text })
export const NewStudyRoomSessionQuery = z.object({ ...input, from: text })
/** questions : par rang (« questions[0][prompt] »), ou une liste. */
export const StudyRoomSessionBody = z.object({
  ...input,
  questions: z
    .union([z.record(z.string(), question).transform((rows) => Object.values(rows)), z.array(question)])
    .default([])
    .catch([]),
})
export type StudyRoomSessionInput = z.infer<typeof StudyRoomSessionBody>
