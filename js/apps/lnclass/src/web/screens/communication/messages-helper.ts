import type { AnnouncementCard } from "#contracts/communication/inboxes.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { scope } from "#i18n/index.ts"

const t = scope(messages, "communication.signature")
const EXCERPT_WORDS = 10

/** `announcement_excerpt` : les dix premiers mots, suivis de « … » s'il en reste. Une espace insécable ne coupe pas un mot. */
export function announcementExcerpt(body: string): string {
  const words = body.split(/[ \t\n\v\f\r]+/).filter(Boolean)
  return words.length > EXCERPT_WORDS ? `${words.slice(0, EXCERPT_WORDS).join(" ")}…` : body
}

/** `announcement_signature` : « Lnclass », « M. Kouassi · SVT », « Mme Kamaté · Direction » ; un auteur anonymisé garde sa seule fonction. */
export function announcementSignature(card: Pick<AnnouncementCard, "authorRole" | "gender" | "lastName" | "materials">): string {
  if (card.authorRole === "team") return t(".team")
  const position = card.authorRole === "school_admin" ? t(".school_admin") : card.materials
  if (card.lastName === null) return position ?? ""
  return [`${t.dynamic(`.${card.gender}`)} ${card.lastName}`, position].filter((part) => part !== null).join(" · ")
}
