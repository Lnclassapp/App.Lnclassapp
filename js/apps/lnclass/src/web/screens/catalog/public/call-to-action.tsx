import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { cx } from "#web/lib/cx.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const t = scope(catalog, "catalog.public.call_to_action")
const COURSES_PATH = "/courses"

/** L'invitation : créer un compte pour un visiteur, ses cours pour un élève, le catalogue pour les autres. */
export function CallToAction({ id, spacing }: { id: string; spacing: string }) {
  const { user } = useShell()
  return (
    <div id={id} className={cx("rounded-card bg-brand-soft p-5 text-center", spacing)}>
      {user ? (
        <>
          <Heading>{t(user.role === "student" ? ".student_title" : ".member_title")}</Heading>
          <div className="mt-4 flex justify-center">
            <Button href={COURSES_PATH} iconEnd="arrow-right">
              {t(user.role === "student" ? ".my_courses" : ".catalog")}
            </Button>
          </div>
        </>
      ) : (
        <>
          <Heading>{t(".visitor_title")}</Heading>
          <div className="mt-4 flex flex-col items-center gap-1">
            <Button href="/student-signup" iconEnd="arrow-right">
              {t(".sign_up")}
            </Button>
            <A
              href="/login"
              className="inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(".sign_in")}
            </A>
          </div>
        </>
      )}
    </div>
  )
}

const Heading = ({ children }: { children: string }) => <p className="font-display text-lg font-medium text-ink">{children}</p>
