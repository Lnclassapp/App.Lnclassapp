import texts from "#i18n/generated/identity/teacher_registrations.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"

const t = scope(texts, "identity.teacher_registrations.school_preview")

/** L'établissement d'un lien encore valable ; « Ce n'est pas votre établissement ? » mène à la voie standard. */
export const SchoolPreview = ({ schoolName, drenaName }: { schoolName: string; drenaName: string }) => (
  <div id="school-preview" className="rounded-ln border border-brand/30 bg-brand-soft px-4 py-3">
    <p className="text-xs tracking-wider text-mute uppercase">{t(".label")}</p>
    <p className="text-base font-medium text-ink">{schoolName}</p>
    <p className="text-sm text-mute">{t(".drena", { drena: drenaName })}</p>
    <A
      href="/teacher-signup?confirmed=1"
      id="other-school"
      className="mt-1 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
    >
      {t(".other_school")} <span aria-hidden="true">›</span>
    </A>
  </div>
)
