import { blankCount, isMultiBlank, type Shown, shown } from "../../lib/answers.ts"
import { isHtml, MARKER } from "../../lib/rich-text.ts"
import { Html, HtmlWithSlots } from "../html.tsx"
import { type FieldProps, letter, SENTENCE } from "./shared.ts"

const MENU =
  "min-h-tap rounded-ln border-2 border-brand-strong bg-brand-soft px-3 py-1 font-medium text-ink focus:outline-2 focus:outline-offset-2 focus:outline-brand"

/** Une option de menu n'est que du texte : avec une formule, le menu propose des lettres et les propositions se lisent dessous. */
function Propositions({ options, caption }: { options: Shown[]; caption: string }) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-mute">{caption}</p>
      <ol className="grid gap-2 sm:grid-cols-2" aria-label={caption}>
        {options.map(({ index, answer }, rank) => (
          <li key={index} className="flex min-h-tap items-center gap-3 rounded-ln border border-line bg-white px-3 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-paper text-sm font-medium text-ink">
              {letter(rank)}
            </span>
            <Html as="span" html={answer.content} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden font-medium text-ink" />
          </li>
        ))}
      </ol>
    </div>
  )
}

export function Select({ question, number, value, onChange }: FieldProps) {
  const several = isMultiBlank(question)
  const lettered = question.answers.some((answer) => isHtml(answer.content))
  const optionsOf = (blank: number) => shown(question).filter(({ answer }) => !several || answer.blank === blank)
  const picked = (blank: number) => (several ? value?.blanks?.[String(blank)] : value?.display_order?.[0]) ?? ""
  const pick = (blank: number, index: string) =>
    onChange(several ? { blanks: { ...value?.blanks, [String(blank)]: index } } : { display_order: index === "" ? [] : [index] })

  const menu = (blank: number, width: string) => (
    <select
      aria-label={several ? `Case ${blank + 1} de la question ${number}` : `Réponse à la question ${number}`}
      value={picked(blank)}
      onChange={(event) => pick(blank, event.target.value)}
      className={`${MENU} ${width}`}
    >
      <option value="">— choisir —</option>
      {optionsOf(blank).map(({ index, answer }, rank) => (
        <option key={index} value={String(index)}>
          {lettered ? letter(rank) : answer.content}
        </option>
      ))}
    </select>
  )

  const blanks = several ? Array.from({ length: blankCount(question) }, (_, blank) => blank) : [0]
  return (
    <>
      {question.content.includes(MARKER) ? (
        <HtmlWithSlots html={question.content} className={SENTENCE} renderSlot={(blank) => menu(blank, "mx-1 my-1 max-w-full")} />
      ) : (
        menu(0, "w-full")
      )}
      {lettered &&
        blanks.map((blank) => (
          <Propositions
            key={blank}
            options={optionsOf(blank)}
            caption={
              several
                ? `Les propositions de la case ${blank + 1} : choisis leur lettre.`
                : "Les propositions : choisis leur lettre dans la liste."
            }
          />
        ))}
    </>
  )
}
