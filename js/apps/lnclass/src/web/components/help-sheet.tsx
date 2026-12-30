import help from "#i18n/generated/shared/help_sheet.ts"
import { scope } from "#i18n/index.ts"
import { HELP_PATH } from "#web/lib/paths.ts"
import { blogLink, publicPageLinks } from "#web/lib/public-pages.ts"
import type { ShellUser } from "#web/lib/shell.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { supportContacts } from "#web/lib/support.ts"
import { A } from "./a.tsx"
import { Icon, type IconName } from "./icon.tsx"
import { Modal } from "./modal.tsx"

const t = scope(help, "shared.help_sheet")

type HelpSheetProps = {
  id?: string
  triggerIcon?: IconName
  triggerClassName?: string | undefined
  /** Écrit le message prêt de WhatsApp (UDR-0128). */
  user?: ShellUser | null
}

/** `shared/help_sheet` : « Besoin d'aide ? », la feuille des contacts ; sans JavaScript, la page /aide. */
export function HelpSheet({ id = "help-sheet", triggerIcon = "question-mark-circle", triggerClassName, user = null }: HelpSheetProps) {
  const shell = useShell()
  const links = [blogLink(shell), ...publicPageLinks(shell, ["mission", "privacy", "terms"])].filter((link) => link !== null)
  return (
    <Modal
      id={id}
      title={t(".title")}
      size="sm"
      placement="sheet"
      trigger={t(".trigger")}
      triggerHref={HELP_PATH}
      triggerVariant="ghost"
      triggerSize="sm"
      triggerIcon={triggerIcon}
      triggerClassName={triggerClassName}
    >
      <ul className="-my-2 divide-y divide-line">
        {supportContacts(shell.support, user).map((contact, index) => {
          const line = `${id}-${contact.key}`
          return (
            <li key={contact.key}>
              <A
                href={contact.href}
                id={line}
                target={contact.external ? "_blank" : undefined}
                rel={contact.external ? "noopener noreferrer" : undefined}
                aria-labelledby={`${line}-title`}
                aria-describedby={contact.hint ? `${line}-hint` : undefined}
                data-autofocus-fallback={index === 0 ? "" : undefined}
                className="flex min-h-18 items-center gap-4 rounded-ln px-1 py-3 active:bg-mist focus-visible:outline-2 focus-visible:outline-brand"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong">
                  <Icon name={contact.icon} />
                </span>
                <span className="min-w-0 flex-1">
                  <span id={`${line}-title`} className="block font-medium text-ink">
                    {t(`.${contact.key}.title`)}
                    {contact.external && <span className="sr-only">{t(".whatsapp.external")}</span>}
                  </span>
                  {contact.hint && (
                    <span id={`${line}-hint`} className="block truncate text-sm text-mute">
                      {contact.hint}
                    </span>
                  )}
                </span>
                <Icon name="chevron-right" variant="mini" className="text-mute" />
              </A>
            </li>
          )
        })}
      </ul>
      {links.length > 0 && (
        <nav id={`${id.replaceAll("-", "_")}_links`} aria-label={t(".footer.label")} className="mt-4 border-t border-line pt-2">
          <ul className="flex flex-wrap justify-center gap-x-4 text-sm">
            {links.map(({ label, href }) => (
              <li key={href}>
                <A
                  href={href}
                  className="inline-flex min-h-tap items-center text-mute underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
                >
                  {label}
                </A>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </Modal>
  )
}
