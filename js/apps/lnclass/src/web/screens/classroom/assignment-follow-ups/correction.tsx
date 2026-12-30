import type { RemediationQuestion } from "#contracts/classroom/assignment-follow-ups.ts"
import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { Solution } from "#web/screens/assessment/exercises/solution.tsx"
import { SheetText } from "#web/screens/catalog/courses/sheets/sheet-text.tsx"

const t = scope(followUps, "classroom.assignment_follow_ups.remediation")

/** La correction d'une question de la remédiation : la bonne réponse, puis l'explication de la fiche ; pour l'enseignant seul. */
export const Correction = ({ question }: { question: RemediationQuestion }) => (
  <div className="mt-3 space-y-2">
    <Answer question={question} />
    {question.explanation?.trim() && (
      <div className="flex gap-2 rounded-ln bg-info-soft px-3 py-2 text-sm text-ink">
        <Icon name="light-bulb" variant="mini" className="mt-0.5 text-info" />
        <SheetText as="p" text={question.explanation} className="min-w-0 flex-1 whitespace-pre-line" />
      </div>
    )}
  </div>
)

function Answer({ question: { kindName, answers, numericTolerance } }: { question: RemediationQuestion }) {
  // Rédigé et cahier : le corrigé type est l'explication.
  if (kindName === "written" || kindName === "notebook") return null
  if (kindName !== "choice" && kindName !== "select") return <Solution question={{ kind: kindName ?? "", answers, numericTolerance }} />
  const right = answers.filter(({ correct }) => correct)
  return (
    <div className="rounded-ln bg-success-soft px-3 py-2 text-sm text-ink">
      <p className="flex items-center gap-1.5 font-medium text-success">
        <Icon name="check-circle" variant="mini" size="sm" />
        {t(".correct_answer", { count: right.length })}
      </p>
      <p className="mt-1">
        {right.map(({ content }, rank) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: une correction ne bouge pas
          <span key={rank}>
            {rank > 0 && " · "}
            <strong>
              <MathText text={content} />
            </strong>
          </span>
        ))}
      </p>
    </div>
  )
}
