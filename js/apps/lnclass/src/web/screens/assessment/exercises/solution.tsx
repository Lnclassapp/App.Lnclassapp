import messages from "#i18n/generated/assessment/exercises.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"

const t = scope(messages, "assessment.exercises.solution")

export type SolutionQuestion = {
  readonly kind: string
  readonly answers: readonly { readonly content: string; readonly matchContent?: string | null }[]
  /** La marge d'une réponse en nombre, « 0.25 ». */
  readonly numericTolerance?: string | number | null
}

/** La solution d'une question, pour qui a le droit de la voir ; jamais rendue à l'élève avant la vérification. */
export const Solution = ({ question }: { question: SolutionQuestion }) => (
  <div className="rounded-ln bg-success-soft px-3 py-2 text-sm text-ink">
    <p className="flex items-center gap-1.5 font-medium text-success">
      <Icon name="check-circle" variant="mini" size="sm" />
      {t(".title")}
    </p>
    <Answer {...question} />
  </div>
)

function Answer({ kind, answers, numericTolerance }: SolutionQuestion) {
  switch (kind) {
    case "fill_blank":
      return (
        <p className="mt-1">
          {answers.map(({ content }, rank) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une solution ne bouge pas
            <span key={rank}>
              {rank > 0 && t(".or")}
              <strong>
                <MathText text={content} />
              </strong>
            </span>
          ))}
        </p>
      )
    case "numeric":
      return (
        <p className="mt-1">
          <strong>
            <MathText text={answers[0]?.content ?? ""} />
          </strong>
          {Number(numericTolerance ?? 0) > 0 && ` ${t(".tolerance", { tolerance: String(Number(numericTolerance)).replace(".", ",") })}`}
        </p>
      )
    case "ordering":
      return (
        <ol className="mt-1 list-inside list-decimal space-y-0.5">
          {answers.map(({ content }, rank) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une solution ne bouge pas
            <MathText key={rank} text={content} as="li" />
          ))}
        </ol>
      )
    case "matching":
      return (
        <ul className="mt-1 space-y-0.5">
          {answers.map(({ content, matchContent }, rank) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: une solution ne bouge pas
            <MathText key={rank} text={`${unwrapParagraph(content)} → ${unwrapParagraph(matchContent ?? "")}`} as="li" />
          ))}
        </ul>
      )
    default:
      return null
  }
}
