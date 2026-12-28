import type { Result } from "../../shared/result.ts"
import type { Actor } from "../entities/actor.ts"
import type { User } from "../entities/user.ts"

/** pwa : l'app installée depuis le navigateur ; android : l'app « Lnclass » du Play Store. */
export type AppChannel = "pwa" | "android"

/** Lecture des comptes et de leur PIN (bcrypt côté repository) ; anonymisation d'un compte. */
export interface UserRepositoryPort {
  find(input: { id: number }): Promise<User | null>
  findByPublicId(input: { publicId: string }): Promise<User | null>
  /** contact déjà normalisé */
  findByContact(input: { contact: string }): Promise<User | null>
  /** Temps constant, même pour un numéro inconnu. */
  authenticate(input: { contact: string; pin: string }): Promise<User | null>
  /** Origine du premier contact, écrite une seule fois : un compte qui en a déjà une n'est pas touché, updated_at compris. → true */
  recordOrigin(input: {
    userId: number
    source: string
    campaign: string | null
    visitorId: string | null
    seenAt: Date | null
  }): Promise<boolean>
  updatePin(input: { userId: number; pin: string }): Promise<boolean>
  /** Noms déjà validés par le domaine. → true */
  updateName(input: { userId: number; firstName: string; lastName: string }): Promise<boolean>
  /** → conflict { contact: ["taken"] } si le numéro appartient à un autre compte */
  updateContact(input: { userId: number; contact: string }): Promise<Result>
  /** Nom remplacé, contact nul, PIN remplacé par un secret aléatoire tiré ici et jamais rendu, anonymized_at posé (ADR-0036 §4). → true */
  anonymize(input: { userId: number; firstName: string; lastName: string; at: Date }): Promise<boolean>
  /** Heure de la dernière ouverture par canal, pwa par défaut ; un autre canal lève une erreur. → true */
  markAppOpened(input: { userId: number; at: Date; channel?: AppChannel }): Promise<boolean>
  /**
   * null pour un compte anonymisé : il n'agit plus, comme un visiteur. schoolId d'un enseignant = currentSchoolId s'il y est
   * rattaché, sinon son école principale, sinon null (ADR-0094 §4.2) ; currentSchoolId est ignoré pour les autres rôles.
   */
  actorFor(input: { userId: number; currentSchoolId?: number | null }): Promise<Actor | null>
  /** Le plus ancien membre actif de l'équipe (compte non anonymisé), auteur des chargements automatiques. */
  oldestActiveTeamActor(): Promise<Actor | null>
}
