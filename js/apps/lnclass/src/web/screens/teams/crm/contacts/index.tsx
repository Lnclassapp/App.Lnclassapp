import type { ContactsModel } from "#contracts/teams/crm/contacts.ts"
import contactTexts from "#i18n/generated/teams/crm/contacts.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { useReloadOnRefresh } from "../follow-ups/school.tsx"
import { ContactItem } from "./contact.tsx"

const t = scope(contactTexts, "teams.crm.contacts.index")

export function Contacts({ schoolPublicId, contacts, reload }: ContactsModel & { reload: () => void }) {
  useReloadOnRefresh(reload)
  return (
    <Card
      title={t(".title")}
      heading="h3"
      footer={
        <Button href={`/teams/schools/${schoolPublicId}/contacts/new`} variant="secondary" icon="plus" modal>
          {t(".new")}
        </Button>
      }
    >
      {contacts.length === 0 ? (
        <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="user-plus" />
      ) : (
        <ul className="divide-y divide-line">
          {contacts.map((contact) => (
            <ContactItem key={contact.publicId} schoolPublicId={schoolPublicId} contact={contact} />
          ))}
        </ul>
      )}
    </Card>
  )
}
