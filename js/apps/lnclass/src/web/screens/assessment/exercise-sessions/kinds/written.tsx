import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { FIELD_INPUT, FIELD_VALID } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { useCounter } from "../../use-counter.ts"
import { type KindProps, WRITTEN_TEXT_MAX } from "./props.ts"

const t = scope(messages, "assessment.exercise_sessions.kinds.written")

/** Réponse rédigée : le début de phrase est un exemple dans la zone, jamais une valeur. */
export function Written({ question, name, number, values = {} }: KindProps) {
  const isReady = useHydrated()
  const { field, count, max, onInput } = useCounter(values.response_text ?? "", WRITTEN_TEXT_MAX)
  const id = `q${number}-response_text`
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="sr-only">
        {t(".label")}
      </label>
      <textarea
        ref={field}
        name={`${name}[response_text]`}
        id={id}
        defaultValue={values.response_text}
        rows={6}
        maxLength={WRITTEN_TEXT_MAX}
        placeholder={question.starter ?? undefined}
        aria-describedby={`q${number}-counter`}
        onInput={onInput}
        className={cx(FIELD_INPUT, "min-h-tap py-3", FIELD_VALID)}
      />
      <p id={`q${number}-counter`} hidden={!isReady} className="text-sm text-mute tabular-nums">
        {t(".counter", { count, max })}
      </p>
    </div>
  )
}
