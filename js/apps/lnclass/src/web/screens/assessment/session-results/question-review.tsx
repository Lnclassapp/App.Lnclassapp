import type { ReviewQuestionModel } from "#contracts/assessment/session-results.ts"
import messages from "#i18n/generated/assessment/session_results.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { KIND_REVIEWS } from "./kinds/index.tsx"

const t = scope(messages, "assessment.session_results")
/** UDR-0087 §3.5 : une mauvaise réponse n'est jamais en rouge ; une réponse que la machine ne corrige pas n'est ni juste ni fausse. */
const VERDICTS = {
  correct: { tone: "success", icon: "check-circle", key: ".show.correct" },
  wrong: { tone: "warning", icon: "x-circle", key: ".show.wrong" },
  unanswered: { tone: "neutral", icon: "minus-circle", key: ".show.unanswered" },
  compare: { tone: "neutral", icon: "pencil", key: ".question_review.compare" },
} as const

type Props = { question: ReviewQuestionModel; isRevealed: boolean; hidden?: boolean | undefined }

/** Une question de la correction. L'explication d'une question corrigée par la machine est dans le bloc « Correction ». */
export function QuestionReview({ question, isRevealed, hidden }: Props) {
  const { number, kind, content, verdict, isHinted, blanks } = question
  const { tone, icon, key } = VERDICTS[verdict]
  const Review = KIND_REVIEWS[kind]
  return (
    <li id={`question_review_${number}`} className="py-4 first:pt-2" hidden={hidden}>
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-medium text-ink">
          {t(".question_review.number", { number })}
          {isHinted && (
            <Badge icon="light-bulb" size="sm">
              {t(".question_review.hint_opened")}
            </Badge>
          )}
        </p>
        <Badge tone={tone} icon={icon} size="sm">
          {t(key)}
        </Badge>
      </div>
      {/* Plusieurs cases : la phrase à cases remplace l'énoncé et ses ___. */}
      {!blanks && <MathText as="p" className="mt-2 whitespace-pre-line text-ink" text={content} />}
      <div className="mt-2">
        <Review question={question} isRevealed={isRevealed} />
      </div>
    </li>
  )
}
