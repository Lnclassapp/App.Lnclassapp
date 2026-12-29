import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"

const t = scope(studentHomes, "classroom.student_homes.next_step.blocked")

/** La période gratuite est terminée : la carte le dit seule, sans l'avis de l'accueil. */
export const Blocked = () => (
  <>
    <p className="text-xs font-medium tracking-wide text-brand-strong uppercase">{t(".overline")}</p>
    <h2 id="student_next_step_title" className="mt-1 line-clamp-2 text-xl font-medium text-ink">
      {t(".title")}
    </h2>
    <Button href="/abonnement" iconEnd="arrow-right" className="mt-4 w-full sm:w-auto" preload={false}>
      {t(".action")}
    </Button>
  </>
)
