import type { Outcome, Question } from "@lnclass/grader"
import type { PackQuestion } from "@lnclass/trial-contract"

export type Clock = () => Date

/** Le correcteur du serveur, le même que celui du téléphone (@lnclass/grader). */
export type GradeCopy = (questions: readonly Question[], responses: Readonly<Record<string, unknown>>) => Outcome

export type Exercise = {
  public_id: string
  title: string
  subject: string
  published: boolean
  questions: PackQuestion[]
  /** Empreinte de la version des questions : un écart avec celle du jeton, et la copie est « stale ». */
  digest: string
}

export type Pack = { student_public_id: string; exercise_public_id: string; digest: string; issued_at: Date }
export type PackCheck = { state: "valid"; pack: Pack } | { state: "expired" } | { state: "invalid" }
export type PackSigner = { sign(pack: Pack): string; check(token: string, now: Date): PackCheck }

export type StoredCopy = {
  student_public_id: string
  client_copy_id: string
  exercise_public_id: string
  percent: number
  answers: Outcome["answers"]
  results: Outcome["results"]
  started_at: Date
  submitted_at: Date
  received_at: Date
}

export type ExerciseReader = { find(publicId: string): Promise<Exercise | null> }

export type CopyRepository = {
  findPercent(studentId: string, clientCopyId: string): Promise<number | null>
  /** false : cette copie est déjà rangée (l'autre envoi a gagné la course). Écriture d'un seul tenant, validée au retour. */
  insert(copy: StoredCopy): Promise<boolean>
}

export type AttemptLimiter = {
  /** Compte un essai puis dit s'il est permis : compté AVANT la vérification, pour que des essais simultanés ne passent pas ensemble. */
  hit(key: string, limit: number, windowMs: number, now: Date): Promise<boolean>
  forget(key: string): Promise<void>
  giveBack(key: string): Promise<void>
}
