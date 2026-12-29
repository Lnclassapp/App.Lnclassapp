import type { ReactNode } from "react"
import profiles from "#i18n/generated/identity/profiles.ts"
import { scope } from "#i18n/index.ts"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"

const t = scope(profiles, "identity.profiles.student_information")

type StudentRowProps = {
  icon: IconName
  label: string
  value: string | null
  /** La ligne entière ouvre cette fenêtre ; sans elle, la ligne se lit seulement. */
  edit?: { href: string; action: string }
  className?: string
}

/** Une ligne du profil de l'élève : pastille d'icône, libellé, valeur, action. */
export function StudentRow({ icon, label, value, edit, className }: StudentRowProps) {
  const body: ReactNode = (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong" aria-hidden="true">
        <Icon name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-mute">{label}</span>
        <span className="block font-medium break-words text-ink tabular-nums">{value}</span>
      </span>
    </>
  )
  return (
    <li className={className}>
      {edit ? (
        <ModalLink
          href={edit.href}
          aria-label={t(".row_label", { action: edit.action, label: label.toLowerCase(), value })}
          className="group -mx-2 flex min-h-tap items-center gap-3 rounded-ln px-2 py-3 transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-brand"
        >
          {body}
          <span className="shrink-0 text-sm font-medium text-brand-strong">{edit.action}</span>
          <Icon name="chevron-right" variant="mini" className="text-mute transition group-hover:translate-x-0.5" />
        </ModalLink>
      ) : (
        <div className="flex min-h-tap items-center gap-3 py-3">{body}</div>
      )}
    </li>
  )
}
