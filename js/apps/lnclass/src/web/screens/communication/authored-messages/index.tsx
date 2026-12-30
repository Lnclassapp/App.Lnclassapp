import type { AuthoredMessagesModel } from "#contracts/communication/authored-messages.ts"
import authored from "#i18n/generated/communication/authored_messages.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { AnnouncementTabs } from "../shared/tabs.tsx"
import { AuthoredMessageRow } from "./row.tsx"

const t = scope(authored, "communication.authored_messages.index")
const tTabs = scope(messages, "communication.tabs")
const NEW = "/announcements/new"

/** `communication/authored_messages/index` : « Mes annonces ». L'enseignant n'a pas de barre du haut ici : le retour la remplace. */
export function AuthoredMessages({ model: { rows, page, pages } }: { model: AuthoredMessagesModel }) {
  const { role } = useShellUser()
  return (
    <Shell title={t(".page_title")} navKey="announcements">
      <PageHeader title={tTabs(".label")} back={role === "teacher" ? { label: t(".back"), href: "/teachers" } : undefined}>
        <Button href={NEW} icon="plus">
          {t(".new")}
        </Button>
      </PageHeader>
      {/* Un enseignant n'arrive ici que s'il écrit des annonces. */}
      <AnnouncementTabs role={role} current="mine" teacherAnnouncements />
      {rows.length === 0 ? (
        <EmptyState title={t(".empty")} icon="megaphone" action={{ label: t(".new"), href: NEW, icon: "plus" }} />
      ) : (
        <>
          <Card id="my_announcements">
            <ul className="-mx-4 divide-y divide-line sm:-mx-6">
              {rows.map((row) => (
                <AuthoredMessageRow key={row.publicId} row={row} />
              ))}
            </ul>
          </Card>
          <Pagination page={page} pages={pages} />
        </>
      )}
    </Shell>
  )
}
