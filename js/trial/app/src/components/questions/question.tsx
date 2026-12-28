import type { PackQuestion, QuestionKind } from "@lnclass/trial-contract"
import { type ComponentType, memo } from "react"
import { isMultiBlank } from "../../lib/answers.ts"
import { MARKER } from "../../lib/rich-text.ts"
import { FigureView } from "../figure.tsx"
import { Html } from "../html.tsx"
import { Choice } from "./choice.tsx"
import { Matching } from "./matching.tsx"
import { Ordering } from "./ordering.tsx"
import { Select } from "./select.tsx"
import type { FieldProps } from "./shared.ts"
import { FillBlank, Notebook, Numeric, Written } from "./text.tsx"

const FIELDS: Record<QuestionKind, ComponentType<FieldProps>> = {
  choice: Choice,
  ordering: Ordering,
  matching: Matching,
  select: Select,
  fill_blank: FillBlank,
  numeric: Numeric,
  written: Written,
  notebook: Notebook,
}

/** Quand la phrase porte elle-même le champ, la légende en est la consigne. */
function legendOf(question: PackQuestion): string {
  if (question.kind === "fill_blank" || (question.kind === "numeric" && isMultiBlank(question))) return "Complète la phrase."
  if (question.kind === "select" && question.content.includes(MARKER)) return "Choisis dans la liste."
  return question.content
}

export const Question = memo(function Question(props: FieldProps) {
  const { question, number } = props
  const Field = FIELDS[question.kind]
  return (
    <li id={`question-${number}`} className="rounded-card border border-line bg-white p-4 shadow-card sm:p-6">
      <fieldset className="min-w-0 space-y-4">
        <legend className="mb-2 w-full">
          <span className="block text-xs font-medium tracking-wide text-mute uppercase">Question {number}</span>
          <Html html={legendOf(question)} className="mt-1 font-display text-xl font-medium text-balance text-ink" />
        </legend>
        {question.figure && <FigureView figure={question.figure} />}
        <Field {...props} />
      </fieldset>
    </li>
  )
})
