import type { ComponentProps } from "react"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { plainMarkup, unwrapParagraph } from "#web/lib/editor-markup.ts"
import { BLANK_MARKER, blankSegments, splitAtBlank } from "../../blanks-helper.ts"
import { type KindProps, LINE_BOX, RESPONSE_TEXT_MAX } from "./props.ts"

const t = scope(messages, "assessment.exercise_sessions")
const Gap = (props: ComponentProps<"input">) => (
  <input
    {...props}
    type="text"
    maxLength={RESPONSE_TEXT_MAX}
    autoComplete="off"
    autoCapitalize="off"
    autoCorrect="off"
    spellCheck={false}
    className="mx-1 inline-block min-w-28 max-w-full rounded-t-ln border-0 border-b-2 border-brand-strong bg-brand-soft px-3 py-1 text-center font-medium text-ink field-sizing-content focus:outline-2 focus:outline-offset-2 focus:outline-brand"
  />
)

/** Texte à trous : un champ à la place de chaque `___`, dans la phrase, à la taille de ce qui est écrit. */
export function FillBlank({ question: { content, blanks }, name, number, values = {} }: KindProps) {
  if (blanks > 1)
    return (
      <div className={LINE_BOX}>
        {blankSegments(unwrapParagraph(content)).map(([kind, part], at) =>
          kind === "text" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'une phrase ne bougent pas
            <MathText key={at} text={part} />
          ) : (
            <Gap
              // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'une phrase ne bougent pas
              key={at}
              name={`${name}[blanks][${part}]`}
              id={`q${number}-blank-${part}`}
              defaultValue={values.blanks?.[part]}
              aria-label={t(".show.blank_label", { index: part + 1, number })}
            />
          ),
        )}
      </div>
    )

  const { before, after } = splitAtBlank(unwrapParagraph(content))
  return (
    <div className={LINE_BOX}>
      <MathText text={before} />
      <Gap
        name={`${name}[response_text]`}
        id={`q${number}-response_text`}
        defaultValue={values.response_text}
        aria-label={plainMarkup(content).replace(BLANK_MARKER, t(".kinds.fill_blank.blank"))}
      />
      {after && <MathText text={after} />}
    </div>
  )
}
