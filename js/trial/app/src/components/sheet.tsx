// La feuille d'exercice en cahier noir et blanc, comme la copie de Rails : l'exercice et la mesure de fluidité montrent la même.
import "../../.generated/exam-sheet.css"
import type { ExercisePack, PostedAnswer } from "@lnclass/trial-contract"
import { memo, type ReactNode, useCallback } from "react"
import type { Answers } from "../lib/answers.ts"
import { plural } from "./banners.tsx"
import { Question } from "./questions/question.tsx"
import type { FieldProps } from "./questions/shared.ts"

export type OnAnswer = (question: number, value: PostedAnswer) => void

/** onChange garde la même adresse : répondre à une question ne redessine qu'elle, pas les vingt autres. */
const Item = memo(function Item({ onAnswer, ...props }: Omit<FieldProps, "onChange"> & { onAnswer: OnAnswer }) {
  const { id } = props.question
  const change = useCallback((value: PostedAnswer) => onAnswer(id, value), [onAnswer, id])
  return <Question {...props} onChange={change} />
})

export function QuestionList({ pack, answers, onAnswer }: { pack: ExercisePack; answers: Answers; onAnswer: OnAnswer }) {
  return (
    <ol className="list-none space-y-6">
      {pack.questions.map((question, index) => (
        <Item key={question.id} question={question} number={index + 1} value={answers[String(question.id)]} onAnswer={onAnswer} />
      ))}
    </ol>
  )
}

export function Sheet({ kind, title, children }: { kind: string; title: string; children: ReactNode }) {
  return (
    <div className="sheet-cahier mx-auto w-full max-w-180">
      <header className="exam-header">
        <span>{kind}</span>
        <span className="exam-header-brand">Lnclass</span>
      </header>
      <h1 className="exam-title">{title}</h1>
      {children}
    </div>
  )
}

export const Count = ({ pack }: { pack: ExercisePack }) => (
  <p className="exam-instructions">{plural(pack.questions.length, "1 question", "%{count} questions")}</p>
)
