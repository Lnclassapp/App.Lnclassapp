import { z } from "zod"
import type { StudyRoomKind } from "./study-rooms.ts"

export type StudyRoomChoice = { id: string; text: string }
/** Le champ de réponse d'une question ; « long_text » : une réponse rédigée. */
export type StudyRoomInput = "choice_one" | "choice_many" | "blanks_text" | "blanks_select" | "order" | "match" | "long_text"

/** Une question du sujet figé, jamais sa correction ; un champ absent du format est vide ou null. */
export type StudyRoomQuestion = {
  key: string
  input: StudyRoomInput
  type: string | null
  /** Titre et énoncé de l'exercice, sur sa première question seulement. */
  exercise: string | null
  statement: string | null
  prompt: string
  details: string | null
  points: number | null
  options: StudyRoomChoice[]
  /** La colonne de droite d'une association. */
  choices: StudyRoomChoice[]
  /** Une liste de propositions par trou à choisir. */
  blankOptions: StudyRoomChoice[][]
  blanks: number
  unit: string | null
  /** Le nombre de réponses à cocher. */
  pick: number
  starter: string | null
}
export type StudyRoomAnswer = string | readonly string[] | Readonly<Record<string, string>>
export type StudyRoomAnswers = Readonly<Record<string, StudyRoomAnswer>>
export type StudyRoomRef = { kind: StudyRoomKind; publicId: string }

export type StudyRoomCopyModel = {
  publicId: string
  title: string
  room: StudyRoomRef & { name: string }
  /** Secondes avant la fermeture, à l'heure du serveur. */
  remaining: number
  /** 0 sans copie reçue. */
  revision: number
  answers: StudyRoomAnswers
  questions: StudyRoomQuestion[]
  /** La clé du brouillon gardé sur l'appareil, la même que dans la page de Rails. */
  draftKey: string
}

/** revision et answers sont jugés par le use case ; answers mal formé vaut absent, comme `permit(answers: {})`. */
export const StudyRoomCopyBody = z.object({
  revision: z.unknown().optional(),
  answers: z.record(z.string(), z.unknown()).catch({}),
})
/** stored : false pour une version déjà dépassée ; revision : celle que le serveur garde. */
export type StudyRoomSaveReply =
  { status: "saved"; stored: boolean; revision: number; remaining: number } | { status: "expired" | "forbidden" | "invalid" | "not_found" }
