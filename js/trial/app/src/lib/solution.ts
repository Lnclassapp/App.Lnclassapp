import type { PackAnswer, PackQuestion } from "@lnclass/trial-contract"
import { blankCount, byPosition } from "./answers.ts"

/** Une ligne du corrigé. right : ce qui va avec, pour une question à relier. HTML ou texte brut, comme dans le paquet. */
export type SolutionLine = { left: string; right: string | null }

const line = (answer: PackAnswer): SolutionLine => ({ left: answer.content, right: null })

/** La bonne réponse, telle qu'on la lit. Vide : c'est l'explication qui sert de corrigé (réponse rédigée, cahier). */
export function solutionLines(question: PackQuestion): SolutionLine[] {
  const right = byPosition(question).filter((answer) => answer.correct)
  switch (question.kind) {
    case "written":
    case "notebook":
      return []
    case "choice":
      return right.map(line)
    case "ordering":
      return byPosition(question).map(line)
    case "matching":
      return byPosition(question).map((answer) => ({ left: answer.content, right: answer.match_content }))
    // Plusieurs écritures acceptées pour une case : la première suffit.
    case "select":
    case "fill_blank":
    case "numeric":
      return Array.from({ length: blankCount(question) }, (_, blank) => right.find((answer) => answer.blank === blank)).flatMap((answer) =>
        answer ? [line(question.unit ? { ...answer, content: `${answer.content} ${question.unit}` } : answer)] : [],
      )
  }
}
