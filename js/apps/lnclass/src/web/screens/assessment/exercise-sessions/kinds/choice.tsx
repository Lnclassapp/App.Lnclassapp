import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { type KindProps, letter } from "./props.ts"

const t = scope(messages, "assessment.exercise_sessions.question_card")
const INPUT =
  "peer size-8 cursor-pointer appearance-none border border-line bg-paper checked:border-brand checked:bg-brand " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

/** Vrai ou faux, choix unique, 2 ou 3 propositions : la pastille de la lettre est le bouton radio ou la case. Jamais « required ». */
export function Choice({ question, name, number, values = {} }: KindProps) {
  const expected = question.expectedCount ?? 1
  const isMultiple = expected > 1
  return (
    <>
      {isMultiple && (
        <p className="text-sm text-mute" data-hint="">
          {t(".hint", { count: expected })}
        </p>
      )}
      <div className="space-y-3" data-expected-count={isMultiple ? expected : undefined}>
        {question.answers.map(({ index, content }) => (
          <label
            key={index}
            className="flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border-2 border-line bg-white px-4 py-3 transition hover:bg-mist has-checked:border-brand-strong has-checked:bg-brand-soft"
          >
            <span className="relative grid shrink-0 place-items-center">
              <input
                type={isMultiple ? "checkbox" : "radio"}
                name={`${name}[display_order][]`}
                value={index}
                defaultChecked={values.display_order?.includes(String(index))}
                id={`q${number}-answer_${index}`}
                className={cx(INPUT, isMultiple ? "rounded-sm" : "rounded-full")}
              />
              <span className="pointer-events-none absolute text-sm font-medium text-ink peer-checked:text-white" aria-hidden="true">
                {letter(index)}
              </span>
            </span>
            <MathText text={content} className="min-w-0 flex-1 font-medium text-ink" />
          </label>
        ))}
      </div>
    </>
  )
}
