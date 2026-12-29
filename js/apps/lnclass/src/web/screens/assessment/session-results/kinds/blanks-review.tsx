import { Fragment } from "react"
import type { ReviewQuestionModel } from "#contracts/assessment/session-results.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { numberWithPrecision, scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"
import { blankSegments } from "../../blanks-helper.ts"

const t = scope(messages, "assessment.session_results.question_review")
const format = (points: number): string => numberWithPrecision(points, { precision: 1, stripInsignificantZeros: true })

type Blanks = NonNullable<ReviewQuestionModel["blanks"]>
type Props = { question: ReviewQuestionModel; blanks: Blanks; isRevealed: boolean; unit?: string | null }

/** La phrase, la réponse et le verdict de chaque case à sa place, puis les points gagnés. */
export const BlanksReview = ({ question, blanks, isRevealed, unit = null }: Props) => (
  <>
    {/* En Rails, chaque morceau est sur sa propre ligne : le paragraphe garde les retours à la ligne. */}
    <p className="leading-loose whitespace-pre-line text-ink">
      {"\n"}
      {blankSegments(unwrapParagraph(question.content)).map(([kind, part], index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: une copie rendue ne bouge pas
        <Fragment key={index}>
          {kind === "text" ? (
            <MathText text={part} />
          ) : (
            <Blank blanks={blanks} at={part} isRevealed={isRevealed} suffix={unit ? ` ${unit}` : ""} />
          )}
          {"\n"}
        </Fragment>
      ))}
    </p>
    <p className="mt-1 text-sm text-mute tabular-nums">
      {t(".blank_points", { earned: format(blanks.earned), total: format(blanks.total) })}
    </p>
  </>
)

function Blank({ blanks, at, isRevealed, suffix }: { blanks: Blanks; at: number; isRevealed: boolean; suffix: string }) {
  const right = blanks.results[at] === true
  const given = blanks.responses[at] ?? ""
  const wanted = blanks.solutions[at] ?? []
  return (
    <span
      className="mx-1 inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 align-middle"
      data-blank-verdict={right ? "correct" : "wrong"}
    >
      <strong className="text-ink">
        <MathText text={given.trim() ? `${given}${suffix}` : "—"} />
      </strong>
      {right ? (
        <Badge tone="success" icon="check-circle" size="sm">
          {t(".blank_correct")}
        </Badge>
      ) : (
        <Badge tone="warning" icon="x-circle" size="sm">
          {t(".blank_wrong")}
        </Badge>
      )}
      {isRevealed && !right && wanted.length > 0 && (
        <MathText
          className="text-sm text-success"
          text={t(".blank_expected", { value: `${wanted.join(" ; ")}${suffix}` })}
          data-correct=""
        />
      )}
    </span>
  )
}
