import type { GapOutcomeKind } from "@lnclass/domain/assessment/entities/gap-outcome"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(messages, "assessment.session_results.gap_outcome")

type Props = {
  outcome: GapOutcomeKind
  courseSlug: string
  essential: { readonly slug: string; readonly name: string }
  /** La feuille d'où vient l'élève, pour y refaire l'exercice ; sans elle, la fiche. */
  redoHref: string | null
  proposedExercise: string | null
}

/** UDR-0120 : l'effet de la copie sur la fiche de l'élève, et l'exercice de la fiche à refaire tant qu'elle est à revoir. */
export function GapOutcomeCard({ outcome, courseSlug, essential, redoHref, proposedExercise }: Props) {
  const lifted = outcome === "lifted"
  const sheet = `notion-${essential.slug}`
  return (
    <div
      id="session_gap_outcome"
      className={`flex items-start gap-3 rounded-card px-4 py-4 text-sm text-ink ${lifted ? "bg-success-soft" : "bg-warning-soft"}`}
    >
      <Icon
        name={lifted ? "check-badge" : "light-bulb"}
        variant="mini"
        size="sm"
        className={`mt-0.5 ${lifted ? "text-success" : "text-warning"}`}
      />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{t(`.${outcome}.message`)}</p>
        <p>{t(`.${outcome}.hint`, { essential: essential.name })}</p>
        {!lifted && (
          <>
            {proposedExercise && (
              <Button
                href={`/courses/${courseSlug}/feuilles/${sheet}#sheet-exercise-${proposedExercise}`}
                iconEnd="arrow-right"
                preload={false}
                className="max-w-full whitespace-normal"
              >
                {t(".redo_proposal")}
              </Button>
            )}
            <A
              href={redoHref ?? `/courses/${courseSlug}#${sheet}`}
              preload={false}
              className="inline-flex min-h-tap items-center font-medium text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(".open_essential")}
            </A>
          </>
        )}
      </div>
    </div>
  )
}
