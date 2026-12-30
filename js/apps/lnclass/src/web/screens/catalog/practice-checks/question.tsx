import { AttemptInput } from "@lnclass/domain/assessment/dtos/attempt-input"
import type { ReactNode } from "react"
import type { PracticeQuestion, PracticeResult, PracticeVerdict } from "#contracts/catalog/practice-checks.ts"
import exerciseSessions from "#i18n/generated/assessment/exercise_sessions.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import { MathText, RichHtml } from "#web/components/rich-html.tsx"
import { plainMarkup, unwrapParagraph } from "#web/lib/editor-markup.ts"
import { blankSegments } from "#web/screens/assessment/blanks-helper.ts"
import { sheetText } from "../sheet-text-helper.ts"
import { hasFormula, letterOf, Propositions } from "./propositions.tsx"

const t = scope(revisionSheets, "catalog.revision_sheets.practice")
const tk = scope(exerciseSessions, "assessment.exercise_sessions.kinds")
const SYMBOLS: Readonly<Record<PracticeVerdict, string>> = { correct: "✓", wrong: "✗", blank: "…" }

type Of<K extends PracticeQuestion["kind"]> = Extract<PracticeQuestion, { kind: K }>
type Menu = { value: number; text: string }[]
/** Ce qu'une sorte de question reçoit : le nom de ses champs, le début de ses identifiants, l'état et le verdict d'une case. */
type Case = {
  number: number
  field: string
  baseId: string
  state(blank: number): { "aria-describedby"?: string; "aria-invalid"?: true }
  verdict(blank: number): ReactNode
}
type KindProps<K extends PracticeQuestion["kind"]> = Case & { question: Of<K> }

const Text = ({ text }: { text: string }) => <RichHtml as="p" className="sheet-text" html={sheetText(text)} math />
const Options = ({ items, lettered }: { items: Menu; lettered: boolean }) => (
  <>
    <option value="">{t(".choose")}</option>
    {items.map(({ value, text }, rank) => (
      <option key={value} value={value}>
        {lettered ? letterOf(rank) : plainMarkup(text)}
      </option>
    ))}
  </>
)
const entriesOf = (items: Menu) => items.map((item, rank) => ({ ...item, letter: letterOf(rank) }))

type QuestionProps = {
  question: PracticeQuestion
  /** De 0 : le nom du champ. */
  index: number
  /** Le slug de la notion. */
  slug: string
  result: PracticeResult | null
  /** Le rang de la réponse du serveur : l'indice se referme après chaque « Vérifier ». */
  attempt: number
}

/**
 * Une question d'entraînement : son énoncé avec les cases dans la phrase, le verdict de chaque case, son indice. Les champs ne sont pas
 * pilotés par React : la saisie reste en place après « Vérifier ». Les valeurs envoyées sont des indices d'affichage.
 */
export function Question({ question, index, slug, result, attempt }: QuestionProps) {
  const number = index + 1
  const baseId = `practice-${slug}-q${number}`
  const verdictId = (blank: number) => `${baseId}-verdict-${blank}`
  const shared: Case = {
    number,
    baseId,
    field: `answers[${index}]`,
    state(blank) {
      const verdict = result?.verdicts[blank]
      return verdict ? { "aria-describedby": verdictId(blank), ...(verdict !== "correct" && { "aria-invalid": true }) } : {}
    },
    // En mots, jamais par la couleur seule.
    verdict(blank) {
      const verdict = result?.verdicts[blank]
      return (
        verdict && (
          <span id={verdictId(blank)} className="sheet-verdict" data-verdict={verdict}>
            <span aria-hidden="true">{SYMBOLS[verdict]}</span> {t(`.${verdict}`)}
          </span>
        )
      )
    },
  }
  return (
    <li id={baseId}>
      <fieldset className="sheet-practice-question">
        <legend className="sr-only">{t(".question", { number })}</legend>
        <Kind question={question} shared={shared} />
        {question.hint?.trim() && (
          <details key={attempt} className="sheet-practice-hint">
            <summary>{t(".hint")}</summary>
            <Text text={question.hint} />
          </details>
        )}
      </fieldset>
    </li>
  )
}

function Kind({ question, shared }: { question: PracticeQuestion; shared: Case }) {
  switch (question.kind) {
    case "numeric":
    case "fill_blank":
    case "select":
      return <Blanks {...shared} question={question} />
    case "choice":
      return <Choice {...shared} question={question} />
    case "ordering":
    case "matching":
      return <Ranks {...shared} question={question} />
    case "written":
      return (
        <>
          <Text text={question.content} />
          <textarea
            name={`${shared.field}[text]`}
            rows={6}
            maxLength={AttemptInput.WRITTEN_TEXT_MAX}
            placeholder={question.starter === null ? undefined : plainMarkup(question.starter)}
            id={`${shared.baseId}-text`}
            className="sheet-input sheet-practice-text"
            aria-label={tk(".written.label")}
          />
        </>
      )
    case "notebook":
      return (
        <>
          <Text text={question.content} />
          <p className="sheet-muted">{t(".notebook")}</p>
        </>
      )
  }
}

/** Les cases dans la phrase ; une question sans `___` a sa case après l'énoncé. */
function Blanks({ question, number, field, baseId, state, verdict }: KindProps<"numeric" | "fill_blank" | "select">) {
  const found = blankSegments(unwrapParagraph(question.content))
  const segments = found.some(([type]) => type === "blank") ? found : [...found, ["blank", 0] as const]
  const blanks = segments.flatMap(([type, value]) => (type === "blank" ? [value] : []))
  const menuOf = (blank: number): Menu =>
    question.kind === "select"
      ? question.choices.filter((choice) => choice.blank === blank).map(({ value, content }) => ({ value, text: content }))
      : []
  const isLettered = (blank: number) => hasFormula(menuOf(blank).map(({ text }) => text))
  const unit = question.unit?.trim() ? question.unit : null

  const input = (blank: number) => {
    const label = unit ? t(".blank_label_unit", { index: blank + 1, number, unit }) : t(".blank_label", { index: blank + 1, number })
    const props = {
      name: `${field}[blanks][${blank}]`,
      id: `${baseId}-blank-${blank}`,
      className: "sheet-input",
      "aria-label": label,
      ...state(blank),
    }
    if (question.kind === "select")
      return (
        <select {...props}>
          <Options items={menuOf(blank)} lettered={isLettered(blank)} />
        </select>
      )
    if (question.kind === "fill_blank") return <input {...props} type="text" autoComplete="off" spellCheck={false} maxLength={200} />
    return (
      <>
        <input {...props} type="text" inputMode="decimal" autoComplete="off" maxLength={200} />
        {unit && <MathText className="sheet-practice-unit" text={unit} />}
      </>
    )
  }
  return (
    <>
      <p className="sheet-practice-line">
        {segments.map(([type, value], at) =>
          type === "text" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: les morceaux d'un énoncé ne changent pas de place
            <RichHtml key={at} as="span" className="sheet-text" html={sheetText(value)} math />
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: idem
            <span key={at} className="sheet-practice-blank">
              {input(value)}
              {verdict(value)}
            </span>
          ),
        )}
      </p>
      {blanks.filter(isLettered).map((blank) => (
        <Propositions
          key={blank}
          id={`${baseId}-blank-${blank}-propositions`}
          caption={blanks.length > 1 ? t(".blank_propositions", { index: blank + 1 }) : t(".propositions")}
          entries={entriesOf(menuOf(blank))}
        />
      ))}
    </>
  )
}

const Choice = ({ question, field, baseId, state, verdict }: KindProps<"choice">) => (
  <>
    <Text text={question.content} />
    <ul className="sheet-practice-choices">
      {question.choices.map((choice, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: la valeur envoyée est cet indice
        <li key={at}>
          <label className="sheet-practice-choice">
            <input
              type={question.multiple ? "checkbox" : "radio"}
              name={`${field}[ids][]`}
              value={at}
              id={`${baseId}-choice-${at}`}
              {...state(0)}
            />
            <RichHtml as="span" html={sheetText(choice)} math />
          </label>
        </li>
      ))}
    </ul>
    {verdict(0)}
  </>
)

/** Un menu par rang : des étapes à remettre en ordre, ou des éléments à relier. */
function Ranks({ question, field, baseId, state, verdict }: KindProps<"ordering" | "matching">) {
  const items: Menu = question.items.map((text, value) => ({ value, text }))
  const lettered = hasFormula(question.items)
  const labels = question.kind === "ordering" ? items.map(({ value }) => tk(".ordering.rank", { n: value + 1 })) : question.rows
  return (
    <>
      <Text text={question.content} />
      {lettered && <Propositions id={`${baseId}-order-propositions`} caption={t(".propositions")} entries={entriesOf(items)} />}
      <div className="sheet-practice-rows">
        {labels.map((label, rank) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: un rang ne change pas de place
          <div key={rank} className="sheet-practice-row">
            <label htmlFor={`${baseId}-order-${rank}`} className="sheet-text">
              <MathText text={label} />
            </label>
            <select name={`${field}[order][]`} id={`${baseId}-order-${rank}`} className="sheet-input" {...state(0)}>
              <Options items={items} lettered={lettered} />
            </select>
          </div>
        ))}
      </div>
      {verdict(0)}
    </>
  )
}
