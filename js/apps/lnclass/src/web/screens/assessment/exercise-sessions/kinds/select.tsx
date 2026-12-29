import type { ComponentProps } from "react"
import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"
import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { cx } from "#web/lib/cx.ts"
import { plainMarkup, unwrapParagraph } from "#web/lib/editor-markup.ts"
import { BLANK_MARKER, blankSegments, splitAtBlank } from "../../blanks-helper.ts"
import { type KindProps, LINE_BOX, letter } from "./props.ts"
import { SelectPropositions } from "./select-propositions.tsx"

const t = scope(messages, "assessment.exercise_sessions")
type Answers = PlayQuestion["answers"]

const Menu = ({ answers, isLettered, className, ...select }: ComponentProps<"select"> & { answers: Answers; isLettered: boolean }) => (
  <select
    {...select}
    className={cx(
      "min-h-tap rounded-ln border-2 border-brand-strong bg-brand-soft px-3 py-1 font-medium text-ink focus:outline-2 focus:outline-offset-2 focus:outline-brand",
      className,
    )}
  >
    <option value="">{t(".kinds.select.choose")}</option>
    {answers.map(({ index, content }, rank) => (
      <option key={index} value={index}>
        {isLettered ? letter(rank) : plainMarkup(content)}
      </option>
    ))}
  </select>
)

/** Choix dans une liste : un menu natif à la place de chaque `___`, ou sous la question. La valeur est l'indice d'affichage. */
export function Select(props: KindProps) {
  const isLettered = props.question.answers.some(({ content }) => content.includes("$"))
  return props.question.blanks > 1 ? <Blanks {...props} isLettered={isLettered} /> : <Single {...props} isLettered={isLettered} />
}

function Blanks({ question: { content, answers, blanks }, name, number, values = {}, isLettered }: KindProps & { isLettered: boolean }) {
  const of = (blank: number) => answers.filter((answer) => answer.blank === blank)
  return (
    <>
      <div className={LINE_BOX}>
        {blankSegments(unwrapParagraph(content)).map(([kind, part], at) =>
          kind === "text" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'une phrase ne bougent pas
            <MathText key={at} text={part} />
          ) : (
            <Menu
              // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'une phrase ne bougent pas
              key={at}
              answers={of(part)}
              isLettered={isLettered}
              name={`${name}[blanks][${part}]`}
              id={`q${number}-blank-${part}`}
              defaultValue={values.blanks?.[part]}
              aria-label={t(".show.blank_label", { index: part + 1, number })}
              className="mx-1 max-w-full"
            />
          ),
        )}
      </div>
      {isLettered &&
        Array.from({ length: blanks }, (_, blank) => (
          <SelectPropositions
            // biome-ignore lint/suspicious/noArrayIndexKey: une liste par case, dans l'ordre des cases
            key={blank}
            answers={of(blank)}
            caption={t(".kinds.select.blank_propositions", { index: blank + 1 })}
          />
        ))}
    </>
  )
}

function Single({ question: { content, answers }, name, number, values = {}, isLettered }: KindProps & { isLettered: boolean }) {
  const { before, after } = splitAtBlank(unwrapParagraph(content))
  const menu = (
    <Menu
      answers={answers}
      isLettered={isLettered}
      name={`${name}[display_order][]`}
      id={`q${number}-display_order`}
      defaultValue={values.display_order?.[0]}
      aria-label={plainMarkup(content).replace(BLANK_MARKER, t(".kinds.select.blank"))}
      className={after === null ? "w-full" : "mx-1 max-w-full"}
    />
  )
  // La ponctuation collée au trou reste avec le menu, jamais seule à la ligne.
  const glued = /^\S*/.exec(after ?? "")?.[0] ?? ""
  return (
    <>
      {after === null ? (
        menu
      ) : (
        <div className={LINE_BOX}>
          <MathText text={before} />
          <span data-gap="" className="whitespace-nowrap">
            {menu}
            {glued}
          </span>
          <MathText text={after.slice(glued.length)} />
        </div>
      )}
      {isLettered && <SelectPropositions answers={answers} caption={t(".kinds.select.propositions")} />}
    </>
  )
}
