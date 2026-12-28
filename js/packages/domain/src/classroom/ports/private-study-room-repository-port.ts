import type { Actor } from "../../identity/entities/actor.ts"
import type { Result } from "../../shared/result.ts"
import type { PrivateStudyRoomPolicy } from "../policies/private-study-room-policy.ts"

export interface PrivateStudyRoomCreated {
  readonly id: number
  readonly publicId: string
  readonly name: string
}

export type StudyRoomInvitationRole = "student" | "teacher"

/** L'invitation posée et son code, montré une seule fois (la base n'en garde que l'empreinte). */
export interface IssuedStudyRoomInvitation {
  readonly invitation: {
    readonly publicId: string
    readonly role: StudyRoomInvitationRole
    readonly expiresAt: Date
    readonly roomPublicId: string
  }
  readonly code: string
}

/** Sans module de port en Rails : ce que les cas d'usage demandent à Repositories::Classroom::PrivateStudyRoomRepository. */
export interface PrivateStudyRoomRepositoryPort {
  create(input: { ownerId: number; name: string }): Promise<Result<PrivateStudyRoomCreated>>
  /** roomId : le public_id. Sous le verrou de la salle, `policy` juge l'acteur ; salle inconnue ou refus : not_found. */
  issue(input: {
    actor: Actor
    roomId: string
    role: StudyRoomInvitationRole
    guestName: string | null
    expiresAt: Date
    policy: (typeof PrivateStudyRoomPolicy)["manage"]
  }): Promise<Result<IssuedStudyRoomInvitation>>
}
