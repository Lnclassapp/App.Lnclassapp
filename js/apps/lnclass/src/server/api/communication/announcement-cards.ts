import type { AnnouncementCard, AnnouncementCarousel } from "#contracts/communication/inboxes.ts"
import type { InboxCarousel, MessageCard } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { TeacherMaterialsQuery } from "#server/infrastructure/identity/queries/teacher-materials-query.ts"

/** Ce que l'écran montre d'une annonce : ni identifiant de matière, ni nom d'un auteur anonymisé. */
export const announcementCard = (card: MessageCard): AnnouncementCard => ({
  publicId: card.publicId,
  title: card.title,
  body: card.body,
  illustration:
    typeof card.illustration === "string" ? card.illustration : { viewBox: card.illustration.viewBox, shapes: card.illustration.shapes },
  theme: card.theme,
  authorRole: card.authorRole,
  gender: card.anonymized ? null : card.gender,
  lastName: card.anonymized ? null : card.lastName,
  materials: TeacherMaterialsQuery.label(card.materials),
  official: card.official,
  image: card.image,
  audio: card.audio,
  dismissed: card.dismissed,
})

/** La bande des accueils (élève, enseignant, direction). */
export const announcementCarousel = ({ cards, anyReadable }: InboxCarousel): AnnouncementCarousel => ({
  cards: cards.map(announcementCard),
  anyReadable,
})
