import messages from "#i18n/generated/assessment/exercise_sessions.ts"
import { scope } from "#i18n/index.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { unwrapParagraph } from "#web/lib/editor-markup.ts"

const t = scope(messages, "assessment.exercise_sessions.show")

/** L'indice ouvert d'une question. */
export const Hint = ({ number, hint }: { number: number; hint: string }) => (
  <div id={`hint_${number}`} className="rounded-ln bg-mist p-3 text-sm">
    <MathText as="p" className="text-ink" text={t(".hint_text", { text: unwrapParagraph(hint) })} />
  </div>
)
