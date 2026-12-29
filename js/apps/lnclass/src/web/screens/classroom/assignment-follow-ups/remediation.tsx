import { ClassRemediation } from "@lnclass/domain/assessment/entities/class-remediation"
import type { RemediationModel } from "#contracts/classroom/assignment-follow-ups.ts"
import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { useReveal } from "#web/components/reveal.tsx"
import { SheetText } from "#web/screens/catalog/courses/sheets/sheet-text.tsx"
import { Correction } from "./correction.tsx"
import { MoreButton } from "./more-button.tsx"

const t = scope(followUps, "classroom.assignment_follow_ups.remediation")

/** « Remédiation à faire en classe » : aucun bouton pour projeter ou assigner, l'enseignant lit et corrige au tableau. */
export function Remediation({ remediation }: { remediation: RemediationModel }) {
  const { exerciseTitle, targets, essentialName, gapCount, present, pitfall, questions } = remediation
  const reveal = useReveal<HTMLOListElement>(questions.length, { limit: ClassRemediation.TARGET_LIMIT })
  return (
    <section id="class_remediation" aria-labelledby="class_remediation_title">
      <h2 id="class_remediation_title" className="px-4 pb-2 text-sm font-medium text-mute">
        {t(".title")}
      </h2>
      <div className="overflow-hidden rounded-card bg-white">
        <div className="space-y-3 p-4">
          <p className="text-xs font-medium tracking-wide text-brand-strong uppercase">{t(".kicker")}</p>
          <h3 className="text-lg leading-snug font-medium text-ink">{exerciseTitle}</h3>
          <p className="text-sm text-mute">
            {/* Deux questions à reprendre au plus : « 3 et 5 ». */}
            {t(".why", { count: targets.length, questions: targets.join(t(".and")), gap: gapCount, present, essential: essentialName })}
          </p>
          <p className="flex flex-wrap gap-2">
            <Badge tone="info">{t(".questions", { count: questions.length })}</Badge>
            <Badge tone="info">{t(".detailed")}</Badge>
          </p>
          {pitfall.trim() && <p className="text-sm text-warning">{t.rich(".pitfall_html", { text: <SheetText text={pitfall} /> })}</p>}
        </div>
        <ol ref={reveal.ref}>
          {questions.map((question, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: les questions gardent l'ordre de la fiche
            <li key={index} className="border-t border-line px-4 py-4" {...reveal.item(index)}>
              <p className="text-xs text-mute">{t(".question_number", { number: index + 1 })}</p>
              <SheetText as="p" text={question.content} className="mt-1 text-base whitespace-pre-line text-ink" />
              <Correction question={question} />
            </li>
          ))}
        </ol>
        {questions.length > ClassRemediation.TARGET_LIMIT && <MoreButton reveal={reveal} bordered />}
      </div>
    </section>
  )
}
