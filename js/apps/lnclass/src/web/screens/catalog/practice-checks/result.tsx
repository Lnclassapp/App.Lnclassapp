import { createElement, type FormEvent, type MouseEvent, type ReactNode, useState } from "react"
import type { PracticeCheck, PracticeModel, PracticeRefused, PracticeReply } from "#contracts/catalog/practice-checks.ts"
import revisionCampaigns from "#i18n/generated/catalog/revision_campaigns.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { MathText, RichHtml } from "#web/components/rich-html.tsx"
import { formBody } from "#web/lib/form-data.ts"
import { useAction } from "#web/lib/use-action.ts"
import { Contact } from "../revision-campaigns/contact.tsx"
import { sheetText } from "../sheet-text-helper.ts"
import { useRevisionPractice } from "../use-revision-practice.ts"
import { Question } from "./question.tsx"

const t = scope(revisionSheets, "catalog.revision_sheets.practice")
const tc = scope(revisionCampaigns, "catalog.revision_campaigns")

/** Le parcours sans compte d'une campagne (`/r/<campaignPath>`) ; revisionAttempt : son jeton d'essai. */
export type GuestPractice = { campaignPath: string; revisionAttempt: string | null }

type ResultProps = {
  courseSlug: string
  notionSlug: string
  practice: PracticeModel
  /** Le titre qui nomme le formulaire. */
  titleId: string
  guest?: GuestPractice | undefined
}

const stateOf = (data: unknown): unknown => (typeof data === "object" && data !== null && "state" in data ? data.state : null)
/** Une limite d'essais posée devant l'API répond sans `state` : elle passe en notification, pas ici. */
const isRefused = (data: unknown): data is PracticeRefused =>
  ["changed", "rate_limited", "subscription_required"].includes(String(stateOf(data)))

/**
 * Le formulaire d'entraînement et, après « Vérifier », le verdict de chaque case puis la « Correction ». Rien n'est gardé : la page ne
 * contient ni réponse ni corrigé avant la réponse du serveur.
 */
export function Result({ courseSlug, notionSlug, practice: shown, titleId, guest }: ResultProps) {
  const [{ reply, attempt }, setAnswer] = useState<{ reply: PracticeReply | null; attempt: number }>({ reply: null, attempt: 0 })
  const keep = (next: PracticeReply) => setAnswer((before) => ({ reply: next, attempt: before.attempt + 1 }))
  const { run, pending } = useAction<PracticeReply>({
    onSuccess(data) {
      keep(data)
      return false
    },
    onFailure: ({ data }) => isRefused(data) && keep(data),
  })
  const token = (reply?.revisionAttempt === undefined ? guest?.revisionAttempt : reply.revisionAttempt) ?? null
  const start = useRevisionPractice(guest?.campaignPath, token)

  const page = guest ? `/r/${guest.campaignPath}` : `/courses/${courseSlug}`
  const path = guest ? `${page}/corriger` : `${page}/notions/${notionSlug}/practice_check`
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run(path, { body: formBody(new FormData(event.currentTarget)) })
  }
  // Sur la page même de la notion, le lien ne ferait que descendre à l'ancre : c'est cette page qui a vieilli.
  const reload = (event: MouseEvent<HTMLAnchorElement>) => {
    if (window.location.pathname !== page) return
    event.preventDefault()
    window.location.hash = `notion-${notionSlug}`
    window.location.reload()
  }
  const frame = (children: ReactNode) =>
    // Le cadre de Rails : la feuille de style du cahier estompe les questions pendant l'envoi.
    createElement("turbo-frame", { id: `practice_${notionSlug}`, "aria-busy": pending || undefined }, children)

  if (reply?.state === "subscription_required")
    return frame(
      <A href="/abonnement" className="text-brand underline">
        {reply.errors.base[0]}
      </A>,
    )
  if (reply?.state === "changed")
    return frame(
      <>
        <p className="sheet-verdict" data-verdict="wrong" role="alert">
          {t(".changed")}
        </p>
        <p>
          <a href={`${page}#notion-${notionSlug}`} className="sheet-button" onClick={reload}>
            {t(".reload")}
          </a>
        </p>
      </>,
    )

  const practice = (reply?.state === "rate_limited" && reply.practice) || shown
  const check = reply?.check ?? null
  const onlyWritten = practice.questions.every(({ kind }) => kind === "written" || kind === "notebook")
  return frame(
    <>
      <form action={path} method="post" data-action-form="" aria-labelledby={titleId} onSubmit={submit} onInput={start}>
        <input type="hidden" name="digest" value={practice.digest} autoComplete="off" />
        {token && <input type="hidden" name="revision_attempt" value={token} autoComplete="off" />}
        {reply?.state === "rate_limited" && (
          <p className="sheet-verdict" data-verdict="wrong" role="alert">
            {guest ? tc(".contact.too_many") : t(".rate_limited")}
          </p>
        )}
        <ol className="sheet-practice-questions">
          {practice.questions.map((question, index) => (
            <Question
              // biome-ignore lint/suspicious/noArrayIndexKey: une question est désignée par sa place
              key={index}
              question={question}
              index={index}
              slug={notionSlug}
              result={check?.questions[index] ?? null}
              attempt={attempt}
            />
          ))}
        </ol>
        {check ? (
          <div className="sheet-practice-feedback" role="status" aria-live="polite">
            {check.status !== "done" && <p>{t(`.${check.status}`)}</p>}
          </div>
        ) : (
          <p className="sheet-practice-help">{t(".help")}</p>
        )}
        <div className="sheet-practice-actions">
          <button type="submit" className="sheet-button" disabled={pending}>
            {pending ? t(".checking") : onlyWritten ? t(".done") : t(".check")}
          </button>
          {check && <Correction key={attempt} check={check} open={guest !== undefined || check.status === "done"} />}
        </div>
      </form>
      {guest && check && (
        <>
          <Button href={`${page}/groupe?from=result`} variant="secondary" icon="user-group" rel="nofollow" preload={false}>
            {tc(".show.join_group")}
          </Button>
          <Contact key={`contact-${attempt}`} campaignPath={guest.campaignPath} revisionContact={reply?.revisionContact ?? null} />
        </>
      )}
    </>,
  )
}

const Correction = ({ check, open }: { check: PracticeCheck; open: boolean }) => (
  <details className="sheet-practice-correction" open={open}>
    <summary className="sheet-button" data-variant="ghost">
      {t(".correction")}
    </summary>
    <ol>
      {check.questions.map(({ number, expected, explanation }) => {
        const question = t(".question", { number })
        return (
          <li key={number}>
            <MathText
              className="sheet-practice-expected"
              text={expected.length > 0 ? t(".expected", { question, answers: expected.join(" ; ") }) : question}
            />{" "}
            <RichHtml as="span" className="sheet-text" html={sheetText(explanation)} math />
          </li>
        )
      })}
    </ol>
  </details>
)
