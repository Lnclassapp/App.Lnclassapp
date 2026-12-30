import type { ContactRow } from "#contracts/teams/crm/contacts.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import contacts from "#i18n/generated/teams/crm/contacts.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(contacts, "teams.crm.contacts.contact")
const label = scope(common, "teams.crm.common")
const LINK = "inline-flex min-h-tap items-center gap-1.5 text-sm font-medium text-brand-strong underline-offset-4 hover:underline"

export const ContactItem = ({ schoolPublicId, contact }: { schoolPublicId: string; contact: ContactRow }) => (
  <li id={`school_contact_${contact.publicId}`} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
    <div className="min-w-0 space-y-1">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium break-words text-ink">{contact.fullName}</span>
        <Badge size="sm">{label(`.positions.${contact.position}`)}</Badge>
      </p>
      {contact.phone && (
        <>
          <p className="text-sm text-mute">{contact.phone.match(/../g)?.join(" ")}</p>
          <p className="flex flex-wrap items-center gap-x-4">
            <a href={`tel:${contact.phone}`} className={LINK}>
              <Icon name="phone" variant="mini" size="sm" />
              {t(".call")}
            </a>
            <a
              href={`https://wa.me/225${contact.phone}`}
              className={LINK}
              target="_blank"
              rel="noopener"
              aria-label={t(".whatsapp_label", { name: contact.fullName })}
            >
              <Icon name="chat-bubble-left-right" variant="mini" size="sm" />
              {t(".whatsapp")}
            </a>
          </p>
        </>
      )}
      {contact.note && <p className="text-sm break-words whitespace-pre-line text-mute">{contact.note}</p>}
    </div>
    <Dropdown label={t(".more")} id={`contact-menu-${contact.publicId}`} fixed>
      <DropdownItem href={`/teams/schools/${schoolPublicId}/contacts/${contact.publicId}/archive`} icon="trash" modal tone="danger">
        {t(".remove")}
      </DropdownItem>
    </Dropdown>
  </li>
)
