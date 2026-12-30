import type { QuestionResult } from "@lnclass/grader"
import type { ExercisePack, PackQuestion } from "@lnclass/trial-contract"
import { useState } from "react"
import { MARKER } from "../lib/rich-text.ts"
import { solutionLines } from "../lib/solution.ts"
import { Button } from "./button.tsx"
import { Html } from "./html.tsx"
import { Icon } from "./icon.tsx"

type Verdict = QuestionResult["verdict"]
const VERDICTS: Record<Verdict, { icon: "correct" | "wrong" | "pencil"; text: string; className: string }> = {
  correct: { icon: "correct", text: "Juste", className: "text-success" },
  wrong: { icon: "wrong", text: "À revoir", className: "text-warning" },
  unscored: { icon: "pencil", text: "Non noté", className: "text-mute" },
}

const FIRST = 3

export function Review({ pack, results }: { pack: ExercisePack; results: QuestionResult[] }) {
  const [all, setAll] = useState(false)
  const questions = all ? pack.questions : pack.questions.slice(0, FIRST)
  const hidden = pack.questions.length - questions.length
  return (
    <section aria-label="Corrigé">
      <h2 className="px-4 pb-2 text-sm font-semibold text-mute">Corrigé</h2>
      <ol className="divide-y divide-line rounded-card bg-white px-4">
        {questions.map((question, index) => (
          <Item
            key={question.id}
            question={question}
            number={index + 1}
            verdict={results.find((result) => result.question_id === question.id)?.verdict}
          />
        ))}
      </ol>
      {hidden > 0 && (
        <Button variant="ghost" full onClick={() => setAll(true)}>
          Voir plus ({hidden})
        </Button>
      )}
    </section>
  )
}

function Item({ question, number, verdict = "unscored" }: { question: PackQuestion; number: number; verdict: Verdict | undefined }) {
  const { icon, text, className } = VERDICTS[verdict]
  const lines = solutionLines(question)
  return (
    <li className="space-y-3 py-4">
      <p className="flex items-center justify-between gap-3 text-sm font-medium">
        <span className="text-mute">Question {number}</span>
        <span className={`inline-flex items-center gap-1 ${className}`}>
          <Icon name={icon} className="size-4" />
          {text}
        </span>
      </p>
      <Html html={question.content.replaceAll(MARKER, "…")} className="overflow-x-auto overflow-y-hidden font-medium text-ink" />
      {lines.length > 0 && (
        <div className="rounded-ln bg-success-soft px-3 py-2">
          <p className="text-sm font-medium text-success">Bonne réponse</p>
          <ul className="mt-1 space-y-1 text-ink">
            {lines.map(({ left, right }, rank) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: le corrigé ne bouge pas, et deux lignes peuvent être identiques
              <li key={rank} className="overflow-x-auto overflow-y-hidden">
                {question.kind === "ordering" && `${rank + 1}. `}
                <Html as="span" html={left} />
                {right !== null && (
                  <>
                    {" → "}
                    <Html as="span" html={right} />
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {question.explanation && (
        <div className="flex gap-2 rounded-ln bg-info-soft px-3 py-2 text-ink">
          <Icon name="explanation" className="mt-0.5 size-5 text-info" />
          <Html html={question.explanation} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden" />
        </div>
      )}
    </li>
  )
}
