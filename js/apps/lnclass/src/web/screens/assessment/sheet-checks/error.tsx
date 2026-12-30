import { Fragment, type ReactNode } from "react"
import type { SheetCheckRefusal } from "#contracts/assessment/sheet-checks.ts"
import checks from "#i18n/generated/assessment/sheet_checks.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"

const t = scope(checks, "assessment.sheet_checks")

type SheetCheckErrorProps = Pick<SheetCheckRefusal, "code"> &
  Partial<SheetCheckRefusal> & {
    exercisePublicId: string
    /** Faux quand la feuille s'affiche avec son message : rien à annoncer. */
    alert?: boolean
  }

/** `assessment/sheet_checks/_error` : une vérification qui n'est pas partie, ou un devoir à rendre, dit dans l'exercice de la feuille. */
export const SheetCheckError = ({ exercisePublicId, alert = true, ...refusal }: SheetCheckErrorProps) => (
  <p id={`sheet-error-${exercisePublicId}`} className="ps-error" role={alert ? "alert" : undefined}>
    {messageOf(refusal)}
  </p>
)

function messageOf({ code, resumeAt, lines = [] }: Omit<SheetCheckErrorProps, "exercisePublicId" | "alert">): ReactNode {
  switch (code) {
    case "paused":
      return resumeAt ? t(".errors.paused", { time: l(resumeAt, "hour_minute") }) : t(".errors.failed")
    case "assigned_pending":
      return t.rich(".errors.assigned_pending_html", { link: <A href="/students/classroom">{t(".class_link")}</A> })
    case "invalid_copy":
      if (lines.length === 0) return t(".errors.invalid_copy")
      return lines.map((line, index) => (
        <Fragment key={line}>
          {index > 0 && <br />}
          {line}
        </Fragment>
      ))
    default:
      return t(`.errors.${code}`)
  }
}
