import { MathText } from "#web/components/rich-html.tsx"

type ChoiceProps = {
  choice: { index: number; letter: string; content: string }
  /** Le nom des champs de la question : `copy[answers][<numéro>]`. */
  field: string
  /** `ps-choice` : QCM, avec sa lettre ; `ps-choice-vf` : vrai ou faux. */
  look: "ps-choice" | "ps-choice-vf"
  role: "radio" | "checkbox"
  picked: boolean
  onPick(): void
}

/** `catalog/courses/sheets/_choice` : une proposition ; ce qui part est son rang dans la feuille, jamais son identifiant. */
export const Choice = ({ choice, field, look, role, picked, onPick }: ChoiceProps) => (
  // biome-ignore lint/a11y/useAriaPropsSupportedByRole: role vaut radio ou checkbox, qui portent tous deux aria-checked
  <button type="button" className={look} role={role} aria-checked={picked} onClick={onPick}>
    {look === "ps-choice" ? (
      <>
        <b className="ps-choice-letter">{choice.letter}.</b>
        <MathText className="ps-choice-label" text={choice.content} />
      </>
    ) : (
      <MathText text={choice.content} />
    )}
    <input type="hidden" name={`${field}[display_order][]`} value={choice.index} disabled={!picked} />
  </button>
)
