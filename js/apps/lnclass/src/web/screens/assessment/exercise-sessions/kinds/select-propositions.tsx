import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"
import { MathText } from "#web/components/rich-html.tsx"
import { letter } from "./props.ts"

/** Une option de menu n'est que du texte : une proposition en formule se lit ici, rendue, et le menu propose sa lettre. */
export const SelectPropositions = ({ answers, caption }: { answers: PlayQuestion["answers"]; caption: string }) => (
  <div className="space-y-2" data-select-propositions="">
    <p className="text-sm text-mute">{caption}</p>
    <ol className="grid gap-2 sm:grid-cols-2" aria-label={caption}>
      {answers.map(({ index, content }, rank) => (
        <li
          key={index}
          className="flex min-h-tap items-center gap-3 rounded-ln border border-line bg-white px-3 py-2"
          data-option-value={index}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line bg-paper text-sm font-medium text-ink">
            {letter(rank)}
          </span>
          <MathText text={content} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden font-medium text-ink" />
        </li>
      ))}
    </ol>
  </div>
)
