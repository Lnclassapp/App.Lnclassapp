import type { UserSheetModel } from "#contracts/teams/cockpit/users.ts"
import users from "#i18n/generated/teams/cockpit/users.ts"
import { scope } from "#i18n/index.ts"
import { userFullName, userPhone, userTel, userWhatsappUrl } from "../users-helper.ts"

const t = scope(users, "teams.cockpit.users.contact")

/** WhatsApp s'ouvre sur l'invitation déjà écrite ; sans numéro, une phrase et aucun bouton. */
export function Contact({ usage, viewerName }: Pick<UserSheetModel, "usage" | "viewerName">) {
  const { contact } = usage
  const name = userFullName(usage)
  return (
    <section aria-labelledby="contact-title" className="mb-5 rounded-card border border-line bg-white p-5">
      <h2 id="contact-title" className="text-base font-medium text-ink">
        {t(".title")}
      </h2>
      {contact === null ? (
        <p className="mt-2 text-sm text-mute">{t(".none")}</p>
      ) : (
        <>
          <p className="mt-2 mb-3 text-lg tabular-nums text-ink">{userPhone(contact)}</p>
          <div className="flex flex-wrap gap-3">
            <a
              href={userTel(contact)}
              aria-label={t(".call_label", { name })}
              className="inline-flex min-h-tap items-center justify-center rounded-ln bg-mist px-5 text-sm font-medium text-ink hover:bg-line focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(".call")}
            </a>
            <a
              href={userWhatsappUrl(usage, contact, viewerName)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t(".whatsapp_label", { name })}
              className="inline-flex min-h-tap items-center justify-center rounded-ln bg-brand px-5 text-sm font-medium text-on-brand focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(".whatsapp")}
            </a>
          </div>
        </>
      )}
    </section>
  )
}
