import type { AnnouncementCard, InboxModel } from "#contracts/communication/inboxes.ts"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import inboxes from "#i18n/generated/communication/inboxes.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import type { Role } from "#web/lib/shell.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { useDismissals } from "../dismissal.ts"
import { Card } from "../messages/card.tsx"
import { AnnouncementTabs } from "../shared/tabs.tsx"

const t = scope(inboxes, "communication.inboxes.show")
/** Sans retour, la page serait une impasse pour l'élève (pas d'onglet) et l'enseignant (pas de barre du haut). */
const BACK: Partial<Record<Role, string>> = { student: "/students", teacher: "/teachers" }

type Item = { card: AnnouncementCard; replaced: boolean }
const served = (cards: readonly AnnouncementCard[]): Item[] => cards.map((card) => ({ card, replaced: false }))
const withReply = (items: Item[], { card }: DismissalReply): Item[] =>
  card ? items.map((item) => (item.card.publicId === card.publicId ? { card, replaced: true } : item)) : items

/** `communication/inboxes/show` : « Reçues » des adultes, « Annonces » de l'élève, la plus récente d'abord. */
export function Inbox({ model }: { model: InboxModel }) {
  const { role } = useShellUser()
  const items = useDismissals(model.cards, served, withReply)
  const audience = role === "student" ? "student" : "adult"
  const back = BACK[role]
  return (
    <Shell title={t(`.page_title.${audience}`)} navKey="announcements">
      <PageHeader title={t(".title")} subtitle={t(`.subtitle.${audience}`)} back={back ? { label: t(".back"), href: back } : undefined} />
      <AnnouncementTabs role={role} current="received" teacherAnnouncements={model.teacherAnnouncements} />
      {items.length === 0 ? (
        <EmptyState title={t(".empty.title")} description={t(`.empty.description.${audience}`)} icon="megaphone" />
      ) : (
        <>
          <ul id="announcements" className="grid gap-3 sm:grid-cols-2">
            {items.map(({ card, replaced }) => (
              // Une carte remplacée repart de zéro, comme en Rails : son audio s'arrête.
              <li key={`${card.publicId}-${card.dismissed}`}>
                <Card card={card} context="list" dismissible={(role === "student" || replaced) && !card.official} />
              </li>
            ))}
          </ul>
          <Pagination page={model.page} pages={model.pages} />
        </>
      )}
    </Shell>
  )
}
