import type { Staff } from "../entities/staff.ts"

export type StaffAttachment = "attached" | "head_taken"
/** « set » porte l'ancienne fonction, lue sous le verrou, pour le journal. */
export type SetPositionOutcome = readonly ["set", string | null] | "unchanged" | "head_taken" | "not_found"

/** Rattachement d'un compte de direction à son établissement (un seul par compte), de son arrivée à son archivage. */
export interface StaffRepositoryPort {
  /** Dans la transaction de l'acceptation de l'invitation ; joined_via « invitation ». « head_taken » : rien n'est écrit. */
  attach(input: { userId: number; schoolId: number; invitedById: number | null; position: string; at: Date }): Promise<StaffAttachment>
  /** Verrouille l'établissement, compte ses directions actives arrivées par le code et rattache sous le plafond ; un refus n'écrit rien. */
  attachByCode(input: {
    userId: number
    schoolId: number
    cap: number
    position: string
    at: Date
  }): Promise<StaffAttachment | "cap_reached">
  /** Un chef actif, autre que exceptUserId ? Lecture sans verrou, pour le message ; les écritures le revérifient sous le verrou. */
  isHeadTaken(input: { schoolId: number; exceptUserId?: number | null }): Promise<boolean>
  /** Change la fonction d'une direction active, sous le verrou de l'établissement ; « not_found » : absent ou archivé. */
  setPosition(input: { userId: number; position: string }): Promise<SetPositionOutcome>
  /** Archivé ou non. */
  findByUserId(input: { userId: number }): Promise<Staff | null>
  /** publicId du compte (users.public_id). */
  findByPublicId(input: { publicId: string }): Promise<Staff | null>
  /** false : déjà archivé ou absent, rien n'est écrit. */
  archive(input: { userId: number; byId: number; at: Date }): Promise<boolean>
  /** Même verrou que attachByCode ; une arrivée par l'invitation se restaure sous la seule règle du chef unique (ADR-0092 §4.3). */
  restore(input: { userId: number; cap: number }): Promise<"restored" | "not_archived" | "cap_reached" | "head_taken">
  /** Archivés strictement avant `at`. */
  archivedBefore(input: { at: Date }): Promise<Staff[]>
  /**
   * Dans la transaction de la suppression à J+30 : verrouille l'établissement et relit le rattachement ; une restauration
   * validée entre-temps le sort de la suppression. true : toujours archivé avant `before`.
   */
  claimForPurge(input: { userId: number; before: Date }): Promise<boolean>
  /** Supprime le rattachement (tâche de suppression à J+30). */
  delete(input: { userId: number }): Promise<void>
}
