import type { Actor } from "../../identity/entities/actor.ts"
import type { Message } from "../entities/message.ts"

export interface MessageRepositoryPort {
  /** Avec ses classes ciblées (classroomIds triés). */
  findByPublicId(input: { publicId: string }): Promise<Message | null>
  /** message : sans id ; son publicId est tiré ici s'il est null. Écrit ses classes ciblées dans la même transaction (une classe inconnue n'écrit rien). */
  create(input: { message: Message }): Promise<Message>
  /**
   * Réécrit la ligne d'id message.id, sauf son auteur et son publicId, et remplace ses classes ciblées. Une ligne déjà figée
   * en base (archivée ou retirée) n'est jamais réécrite, même par une écriture lue avant son gel. → null : déjà figée.
   */
  update(input: { message: Message }): Promise<Message | null>
  /** Modifier une annonce publiée la rend à ceux qui l'avaient masquée. → rejets effacés. */
  clearDismissals(input: { messageId: number }): Promise<number>
  /** Annonces programmées dont l'heure est venue (published_at <= now), les plus anciennes d'abord. */
  dueForPublication(input: { now: Date }): Promise<Message[]>
  /** Rôle du compte auteur, lu sur users.role : rien ne le stocke sur l'annonce. */
  authorRole(input: { message: Message }): Promise<Actor["role"]>
  /**
   * À appeler DANS la transaction de la parution : verrouille la ligne users de l'auteur (SELECT … FOR NO KEY UPDATE) jusqu'à
   * sa fin, puis lit ses annonces en ligne : deux parutions du même auteur se suivent. En ligne = published et now < ends_at ;
   * published_at n'est pas comparé (une parution qui a lu son horloge avant le verrou compte celle qui vient d'avoir lieu).
   * La plus ancienne d'abord (published_at, puis id). schoolId : cet établissement seulement ; null ou absent : tous.
   */
  liveOf(input: { authorId: number; now: Date; schoolId?: number | null }): Promise<Message[]>
  /**
   * Pour le job, sous le verrou de l'auteur : passe en published l'annonce encore programmée et due, en une écriture
   * conditionnelle qui ne touche à aucune autre colonne. → null : plus programmée ou pas encore due, rien n'est écrit.
   */
  publishScheduled(input: { id: number; now: Date }): Promise<Message | null>
}
