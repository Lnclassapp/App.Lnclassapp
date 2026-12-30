import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { AnnouncementCard, AnnouncementCarousel } from "#contracts/communication/inboxes.ts"
import type { InboxCarousel, MessageCard } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"

const UNNAMED = { gender: null, lastName: null } as const
const isNamed = (card: MessageCard): boolean => !card.anonymized && card.authorRole !== "team"

/** Ce que l'écran montre d'une annonce : ni identifiant de matière, ni nom que la signature ne dit pas (auteur anonymisé, équipe Lnclass). */
export const announcementCard = (card: MessageCard): AnnouncementCard => ({
  publicId: card.publicId,
  title: card.title,
  body: card.body,
  illustration:
    typeof card.illustration === "string" ? card.illustration : { viewBox: card.illustration.viewBox, shapes: card.illustration.shapes },
  theme: card.theme,
  authorRole: card.authorRole,
  ...(isNamed(card) ? { gender: card.gender, lastName: card.lastName } : UNNAMED),
  materials: TeacherMaterialsQuery.label(card.materials),
  official: card.official,
  image: card.image,
  audio: card.audio,
  dismissed: card.dismissed,
})

/** La bande des accueils. Celle de la direction signe ses cartes ; celle de l'élève et de l'enseignant, non : le nom n'y part pas. */
export const announcementCarousel = ({ cards, anyReadable }: InboxCarousel, { role }: { role: Actor["role"] }): AnnouncementCarousel => ({
  cards: cards.map((card) => ({ ...announcementCard(card), ...(role === "school_admin" ? {} : { ...UNNAMED, materials: null }) })),
  anyReadable,
})
