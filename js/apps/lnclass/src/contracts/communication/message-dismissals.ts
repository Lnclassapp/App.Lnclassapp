import type { AnnouncementCard, AnnouncementCarousel } from "./inboxes.ts"

/** Masquer ou réafficher : la carte de « Reçues » (null si elle n'est plus lisible) et la bande de l'accueil, à remplacer sur place. */
export type DismissalReply = { card: AnnouncementCard | null; carousel: AnnouncementCarousel }
