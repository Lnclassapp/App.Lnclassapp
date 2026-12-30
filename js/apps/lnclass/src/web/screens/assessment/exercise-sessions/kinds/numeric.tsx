import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"
import { blankSegments } from "../../blanks-helper.ts"
import { useNumeric } from "../../use-numeric.ts"
import { type KindProps, RESPONSE_TEXT_MAX } from "./props.ts"

const show = scope(messages, "assessment.exercise_sessions.show")
const t = scope(messages, "assessment.exercise_sessions.kinds.numeric")

/** Réponse en nombre : un grand champ et « ± », ou une phrase avec un champ par case. */
export const Numeric = (props: KindProps) => (props.question.blanks > 1 ? <NumericBlanks {...props} /> : <SingleNumber {...props} />)

function NumericBlanks({ question, name, number, values = {} }: KindProps) {
  const unit = question.unit?.trim() ? question.unit : null
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-3 text-lg leading-loose text-ink">
      {blankSegments(unwrapParagraph(question.content)).map(([kind, part], at) =>
        kind === "text" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'une phrase ne bougent pas
          <MathText key={at} text={part} className="whitespace-pre-line" />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'une phrase ne bougent pas
          <span key={at} className="inline-flex max-w-full items-center gap-2">
            <input
              type="text"
              name={`${name}[blanks][${part}]`}
              id={`q${number}-blank-${part}`}
              defaultValue={values.blanks?.[part]}
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              maxLength={RESPONSE_TEXT_MAX}
              aria-label={
                unit ? show(".blank_label_unit", { index: part + 1, number, unit }) : show(".blank_label", { index: part + 1, number })
              }
              className="h-12 min-w-24 max-w-full rounded-ln border-2 border-line bg-white px-3 font-display text-xl text-ink tabular-nums focus:border-brand-strong focus:outline-none"
            />
            {unit && <MathText text={unit} className="font-display text-lg font-medium text-ink" />}
          </span>
        ),
      )}
    </div>
  )
}

function SingleNumber({ question, name, number, values = {} }: KindProps) {
  const unit = question.unit?.trim() ? question.unit : null
  const { isRefused, flipSign, field } = useNumeric(t(".invalid"))
  const id = `q${number}-response_text`
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs font-medium tracking-wide text-mute uppercase">
        {t(".label")}
      </label>
      <div className="flex items-stretch gap-3">
        <button
          type="button"
          onClick={flipSign}
          aria-label={t(".sign")}
          className="grid size-16 shrink-0 cursor-pointer place-items-center rounded-ln border-2 border-line bg-white font-display text-2xl font-medium text-ink hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          ±
        </button>
        <input
          {...field}
          type="text"
          name={`${name}[response_text]`}
          id={id}
          defaultValue={values.response_text}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          maxLength={RESPONSE_TEXT_MAX}
          aria-describedby={cx(isRefused && `q${number}-numeric-error`, `q${number}-numeric-hint`, unit && `q${number}-numeric-unit`)}
          aria-invalid={isRefused || undefined}
          className="h-16 min-w-0 flex-1 rounded-ln border-2 border-line bg-white px-4 font-display text-3xl font-medium text-ink tabular-nums focus:border-brand-strong focus:outline-none"
        />
        {unit && (
          <MathText
            text={unit}
            id={`q${number}-numeric-unit`}
            className="flex shrink-0 items-center font-display text-2xl font-medium text-ink"
          />
        )}
      </div>
      <p id={`q${number}-numeric-error`} className="text-sm font-medium text-error" hidden={!isRefused}>
        {t(".invalid")}
      </p>
      <p id={`q${number}-numeric-hint`} className="text-sm text-mute">
        {t(".hint")}
      </p>
    </div>
  )
}
