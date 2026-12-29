import { useEffect, useRef } from "react"
import results from "#i18n/generated/assessment/session_results.ts"
import messages from "#i18n/generated/shared/offline.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { gradeOf } from "../../offline/grade.ts"
import { type OfflineResultModel, type ResultRow, useServerPercent } from "../../offline/use-copy.ts"
import { gradeOrRedo } from "../badges-helper.ts"

const t = scope(messages, "offline.result")
const queue = scope(messages, "offline.queue")
const review = scope(results, "assessment.session_results.question_review")

/**
 * La note provisoire d'une copie rendue hors ligne ; elle prend la place de la feuille et le focus va à son titre.
 * Une fois la copie envoyée, la note du serveur la remplace.
 */
export function OfflineResult({ exercisePublicId, copyId, percent, earned, rows }: OfflineResultModel & { exercisePublicId: string }) {
  const title = useRef<HTMLHeadingElement>(null)
  useEffect(() => title.current?.focus(), [])
  const confirmed = useServerPercent(copyId)
  const grade = gradeOrRedo(gradeOf(confirmed ?? percent, earned))
  return (
    <section id="offline_result" aria-labelledby="offline_result_title">
      <div className="flex items-center gap-2">
        <h1 id="offline_result_title" ref={title} tabIndex={-1} className="font-display text-2xl font-medium text-ink focus:outline-none">
          {t(".title")}
        </h1>
        {confirmed === null && (
          <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">{t(".provisional")}</span>
        )}
      </div>
      <p className="mt-1 font-display text-4xl font-medium tabular-nums">{grade}</p>
      <p className="mt-2 text-sm text-mute" role="status">
        {confirmed === null ? t(".explain") : queue(".synced", { grade })}
      </p>
      <ol className="mt-6 grid list-none gap-4">
        {rows.map((row, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: la liste des questions ne change pas
          <Row key={index} {...row} />
        ))}
      </ol>
      <div className="mt-6">
        <Button href={`/exercises/${exercisePublicId}`} variant="secondary">
          {t(".back")}
        </Button>
      </div>
    </section>
  )
}

/** Verdict, énoncé, bonne réponse, explication : du texte, ses formules et les balises permises de l'éditeur. */
const Row = ({ verdict, content, solution, explanation }: ResultRow) => (
  <li className="rounded-card border border-line bg-white p-4 shadow-card">
    <p className="flex items-center gap-2 text-sm font-medium">
      {verdict === "correct" && (
        <span className="text-success">
          <Icon name="check-circle" variant="mini" size="sm" />
        </span>
      )}
      {verdict === "wrong" && (
        <span className="text-warning">
          <Icon name="x-circle" variant="mini" size="sm" />
        </span>
      )}
      <span>{t(`.verdict.${verdict}`)}</span>
    </p>
    <MathText as="p" className="mt-2 font-medium whitespace-pre-line text-ink" text={content} />
    {solution && (
      <div className="mt-3 rounded-ln bg-success-soft px-3 py-2 text-sm text-ink">
        <p className="font-medium text-success">{review(".right_answer")}</p>
        <MathText as="p" className="mt-1 whitespace-pre-line" text={solution} />
      </div>
    )}
    {explanation && (
      <div className="mt-3 flex gap-2 rounded-ln bg-info-soft px-3 py-2 text-sm text-ink">
        <Icon name="light-bulb" variant="mini" className="mt-0.5 text-info" />
        <MathText as="p" className="min-w-0 flex-1 whitespace-pre-line" text={explanation} />
      </div>
    )}
  </li>
)
