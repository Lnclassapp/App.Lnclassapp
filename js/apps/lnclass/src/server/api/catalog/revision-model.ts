import type { Question } from "@lnclass/domain/assessment/entities/question"
import type { NotionPractice } from "@lnclass/domain/catalog/entities/notion-practice"
import type { Check } from "@lnclass/domain/catalog/entities/practice-grading"
import { RevisionPreview } from "@lnclass/domain/catalog/entities/revision-preview"
import type { PracticeCheck, PracticeModel, PracticeQuestion } from "#contracts/catalog/practice-checks.ts"
import type { NotionGapsModel, NotionProposal, RevisionBlock, RevisionLessonModel } from "#contracts/catalog/revision-sheets.ts"
import type { ClassroomGapsDetail } from "#server/infrastructure/assessment/queries/classroom-gaps-query.ts"
import type { RemediationProposal } from "#server/infrastructure/assessment/queries/remediation-proposals-query.ts"
import type { Revision, RevisionNotion } from "#server/infrastructure/catalog/queries/revision-sheet-query.ts"

const BLOCKS: readonly [RevisionBlock, number][] = [
  ["remember", RevisionPreview.REMEMBER],
  ["method", RevisionPreview.METHOD],
  ["figure", RevisionPreview.FIGURE],
  ["example", RevisionPreview.EXAMPLE],
  ["practice", RevisionPreview.PRACTICE],
  ["pitfall", RevisionPreview.PITFALL],
]

type Options = {
  /** L'équipe voit le statut de chaque notion, pour son menu ⋮. */
  isTeam?: boolean
  /** Leçon vue depuis une classe : `{ essential_slug => détail }`. */
  classGaps?: ReadonlyMap<string, ClassroomGapsDetail> | null
  /** Élève : `{ essential_slug => proposition }`. */
  proposals?: ReadonlyMap<string, RemediationProposal> | null
  /** La fiche à imprimer n'a pas « Je m'entraîne ». */
  printable?: boolean
}

/** La fiche de révision pour l'écran `Sheet` ou `RevisionSheet` ; null si elle est vide. `cut: null` : la fiche se lit en entier. */
export function revisionModel({ sheet, cut }: Pick<Revision, "sheet" | "cut">, options: Options = {}): RevisionLessonModel | null {
  if (!sheet) return null
  const { courseSlug, name, subtitle, material, level, theme } = sheet
  const notions = sheet.notions.map((notion, index) => ({ ...notionModel(notion, options), rest: restOf(cut, index) }))
  return { courseSlug, name, subtitle, material, level, theme, cut: cut !== null, notions }
}

const restOf = (cut: RevisionPreview | null, notion: number): "all" | RevisionBlock[] =>
  cut?.isRest(notion) ? "all" : BLOCKS.filter(([, block]) => cut?.isRest(notion, block)).map(([name]) => name)

const notionModel = (notion: RevisionNotion, { isTeam = false, classGaps, proposals, printable = false }: Options) => {
  const { slug, name, status, sheet, figure, practice } = notion
  const [gaps, proposal] = [classGaps?.get(slug), proposals?.get(slug)]
  return {
    slug,
    name,
    status: isTeam ? status : null,
    remember: sheet.remember,
    methodSteps: [...sheet.methodSteps],
    exampleStatement: sheet.exampleStatement,
    exampleSteps: [...sheet.exampleSteps],
    pitfall: sheet.pitfall,
    figure: figure && { kind: figure.kind, params: figure.params, controls: figure.controls, description: figure.description },
    practice: practice && !printable ? practiceModel(practice) : null,
    classGaps: gaps ? gapsModel(gaps) : null,
    proposal: proposal ? proposalModel(proposal) : null,
  }
}

/** Sans l'identifiant de l'élève. */
const gapsModel = ({ pending, lifted }: ClassroomGapsDetail): NotionGapsModel => ({
  pending: pending.map(({ displayName, openedOn, failedSessionsCount }) => ({ displayName, openedOn, failedSessionsCount })),
  lifted: lifted.map(({ displayName, resolvedOn }) => ({ displayName, resolvedOn })),
})
const proposalModel = ({ essentialSlug, courseSlug, exercisePublicId }: RemediationProposal): NotionProposal => ({
  essentialSlug,
  courseSlug,
  exercisePublicId,
})

/** practice : déjà sans correction (`CheckPractice.shown`), celle de RevisionSheetQuery ou de `Check`. */
export const practiceModel = ({ statement, digest, questions }: NotionPractice): PracticeModel => ({
  statement,
  digest,
  questions: questions.map((question) => ({ content: question.content, hint: question.hint, ...kindModel(question) })),
})

type KindModel = PracticeQuestion extends infer Q ? (Q extends PracticeQuestion ? Omit<Q, "content" | "hint"> : never) : never

/** Ce que la page montre de chaque sorte de question. Le rang d'une étape ou d'une paire est la solution : jamais dans le modèle. */
function kindModel(question: Question): KindModel {
  const { answers, unit } = question
  const kind = question.kindName
  switch (kind) {
    case "numeric":
    case "fill_blank":
      return { kind, unit }
    case "select":
      return { kind, unit, choices: answers.map(({ blank, content }, value) => ({ value, blank, content })) }
    case "choice":
      return { kind, multiple: question.questionType.startsWith("multiple"), choices: answers.map(({ content }) => content) }
    case "ordering":
      return { kind, items: answers.map(({ content }) => content) }
    case "matching":
      return {
        kind,
        rows: [...answers].sort((a, b) => a.position - b.position).map(({ content }) => content),
        items: answers.map(({ matchContent }) => matchContent ?? ""),
      }
    case "written":
      return { kind, starter: question.starter }
    default:
      return { kind: "notebook" }
  }
}

/** Le verdict et le corrigé, après « Vérifier » seulement. */
export const checkModel = ({ status, questions }: Check): PracticeCheck => ({
  status,
  questions: questions.map(({ number, verdicts, expected, explanation }) => ({
    number,
    verdicts: [...verdicts],
    expected: [...expected],
    explanation,
  })),
})
