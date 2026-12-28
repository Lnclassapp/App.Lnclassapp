import { RichHtml } from "#web/components/rich-html.tsx"
import { sheetText } from "../sheet-text-helper.ts"

export type Proposition = { letter: string; value: number; text: string }

/** La lettre d'une proposition, de « A ». */
export const letterOf = (rank: number): string => String.fromCharCode(65 + rank)
/** Une option de menu n'est que du texte : dès qu'une proposition est une formule, le menu propose des lettres (UDR-0183). */
export const hasFormula = (texts: readonly string[]): boolean => texts.some((text) => text.includes("$"))

/** Les propositions lettrées d'un menu de « Je m'entraîne » : elles se lisent ici, formules rendues. */
export const Propositions = ({ id, caption, entries }: { id: string; caption: string; entries: readonly Proposition[] }) => (
  <div className="sheet-practice-propositions">
    <p className="sheet-muted" id={`${id}-caption`}>
      {caption}
    </p>
    <ol className="sheet-practice-choices" id={id} aria-labelledby={`${id}-caption`}>
      {entries.map(({ letter, value, text }) => (
        <li key={value} className="sheet-practice-choice" data-option-value={value}>
          <span className="sheet-practice-letter">{letter}</span> <RichHtml as="span" className="sheet-text" html={sheetText(text)} math />
        </li>
      ))}
    </ol>
  </div>
)
