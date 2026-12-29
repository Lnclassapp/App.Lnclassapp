import type { AnnouncementFormModel, EditedAnnouncement, NewAnnouncementModel } from "#contracts/communication/authored-messages.ts"
import authored from "#i18n/generated/communication/authored_messages.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { AnnouncementForm } from "./form.tsx"

const tTabs = scope(messages, "communication.tabs")
const texts = authored.communication.authored_messages

type PageProps = { texts: { page_title: string; title: string }; model: AnnouncementFormModel; announcement?: EditedAnnouncement }
/** Le formulaire en page entière, jamais en fenêtre. */
export const AnnouncementFormPage = ({ texts: { page_title, title }, ...form }: PageProps) => (
  <Shell title={page_title} navKey="announcements">
    <PageHeader title={title} back={{ label: tTabs(".mine"), href: "/announcements/mine" }} />
    <Card>
      <AnnouncementForm {...form} />
    </Card>
  </Shell>
)

/** `communication/authored_messages/new`. */
export const NewAnnouncement = ({ model }: { model: NewAnnouncementModel }) => <AnnouncementFormPage texts={texts.new} model={model} />
