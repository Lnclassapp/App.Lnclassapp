import type { ComponentType } from "react"
import type { QuestionKind } from "#contracts/assessment/exercise-sessions.ts"
import { Choice } from "./choice.tsx"
import { FillBlank } from "./fill-blank.tsx"
import { Matching } from "./matching.tsx"
import { Notebook } from "./notebook.tsx"
import { Numeric } from "./numeric.tsx"
import { Ordering } from "./ordering.tsx"
import type { KindProps } from "./props.ts"
import { Select } from "./select.tsx"
import { Written } from "./written.tsx"

/** `render "assessment/exercise_sessions/kinds/#{kind_name}"` : les champs d'une question, selon son type. */
export const KIND_FIELDS: Readonly<Record<QuestionKind, ComponentType<KindProps>>> = {
  choice: Choice,
  fill_blank: FillBlank,
  matching: Matching,
  notebook: Notebook,
  numeric: Numeric,
  ordering: Ordering,
  select: Select,
  written: Written,
}
