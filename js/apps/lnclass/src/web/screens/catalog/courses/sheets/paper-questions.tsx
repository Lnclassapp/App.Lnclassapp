import { FillBlank } from "@lnclass/domain/assessment/entities/question-kinds/fill-blank"
import type { ReactNode } from "react"
import type { PaperQuestion } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { usePaperTable } from "#web/screens/catalog/use-paper-table.ts"
import { QuestionImage } from "./question-image.tsx"
import { SheetText } from "./sheet-text.tsx"

const t = scope(courses, "catalog.courses.sheets.paper")

/** a, b, c… : le rang de la question dans l'exercice, qu'une nouvelle suite ne remet pas à zéro. */
export const letterOf = ({ number }: { number: number }): string => String.fromCharCode(96 + number)
const columnOf = (rank: number): string => String.fromCharCode(65 + rank)
const genreOf = ({ kind }: PaperQuestion) => (kind === "true_false" || kind === "mcq" ? kind : "other")

type RunProps = { questions: PaperQuestion[]; caption: string }

/** Les questions de l'épreuve, par suites de même genre : tableau V/F, tableau de QCM ou liste. */
export function PaperQuestions({ exerciseNumber, questions }: { exerciseNumber: number; questions: PaperQuestion[] }) {
  const runs: PaperQuestion[][] = []
  for (const question of questions) {
    const run = runs.at(-1)
    if (run?.[0] && genreOf(run[0]) === genreOf(question)) run.push(question)
    else runs.push([question])
  }
  return runs.map((run) => {
    const [first] = run
    const last = run.at(-1)
    if (!first || !last) return null
    const caption = t(".caption", { number: exerciseNumber, first: letterOf(first), last: letterOf(last) })
    const Run = RUNS[genreOf(first)]
    return <Run key={first.number} questions={run} caption={caption} />
  })
}

const Instruction = ({ children }: { children: ReactNode }) => <p className="ps-paper-instruction">{children}</p>

const TrueFalse = ({ questions, caption }: RunProps) => (
  <>
    <Instruction>{t(".instruction.true_false")}</Instruction>
    <table className="ps-paper-table ps-paper-table--tf">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{t(".number")}</th>
          <th scope="col">{t(".statement")}</th>
        </tr>
      </thead>
      <tbody>
        {questions.map((question) => (
          <tr key={question.number}>
            <th scope="row">{letterOf(question)}</th>
            <td>
              <QuestionImage image={question.image} />
              <SheetText text={question.content} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </>
)

/** Sur téléphone, le CSS fait de chaque ligne une grille : les rôles gardent le tableau aux lecteurs d'écran. */
function MultipleChoice({ questions, caption }: RunProps) {
  const table = usePaperTable()
  const columns = Array.from({ length: Math.max(...questions.map(({ choices }) => choices.length)) }, (_, rank) => columnOf(rank))
  return (
    <>
      <Instruction>{t(questions.some(({ expected }) => expected !== null) ? ".instruction.mcq_multiple" : ".instruction.mcq")}</Instruction>
      {/* biome-ignore-start lint/a11y/noRedundantRoles: `display: grid` retire au tableau ses rôles */}
      <table ref={table} className="ps-paper-table ps-paper-table--mcq" role="table">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              {t(".number")}
            </th>
            <th scope="col" role="columnheader">
              {t(".statement")}
            </th>
            {columns.map((letter) => (
              <th key={letter} scope="col" role="columnheader">
                {letter}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {questions.map((question) => (
            <tr key={question.number} role="row">
              <th scope="row" role="rowheader">
                {letterOf(question)}
              </th>
              <td role="cell">
                <QuestionImage image={question.image} />
                <SheetText text={question.content} />
                {question.expected !== null && (
                  <>
                    <br />
                    <span className="ps-instruction">{t("catalog.courses.sheets.choose_count", { count: question.expected })}</span>
                  </>
                )}
              </td>
              {columns.map((letter, rank) => (
                <td key={letter} role="cell" data-letter={letter}>
                  {question.choices[rank] !== undefined && <SheetText as="div" className="ps-paper-choice" text={question.choices[rank]} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {/* biome-ignore-end lint/a11y/noRedundantRoles: fin du tableau */}
    </>
  )
}

const List = ({ questions }: RunProps) => (
  <ol className="ps-paper-list">
    {questions.map((question) => (
      <li key={question.number}>
        <b>{letterOf(question)}.</b> <QuestionImage image={question.image} />
        <SheetText text={question.content.replaceAll(FillBlank.MARKER, "…")} />
        {question.kind === "calculation" && question.unit && (
          <>
            {" "}
            <span className="ps-paper-unit">…… {question.unit}</span>
          </>
        )}
        {question.lists.map((list, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: listes fixes, deux éléments peuvent se lire pareil
          <ul key={index} className="ps-paper-items">
            {list.map((element, rank) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: même raison
              <SheetText key={rank} as="li" text={element} />
            ))}
          </ul>
        ))}
      </li>
    ))}
  </ol>
)

const RUNS = { true_false: TrueFalse, mcq: MultipleChoice, other: List }
