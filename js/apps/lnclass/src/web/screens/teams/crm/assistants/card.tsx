import { useState } from "react"
import type { AssistantsModel } from "#contracts/teams/crm/assistants.ts"
import type { BriefingReply } from "#contracts/teams/crm/briefings.ts"
import type { GenerationModel } from "#contracts/teams/crm/generations.ts"
import type { PedagogyReportReply } from "#contracts/teams/crm/pedagogy-reports.ts"
import assistants from "#i18n/generated/teams/crm/assistants.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { type ActionOptions, useAction } from "#web/lib/use-action.ts"
import { Briefing } from "../briefings/briefing.tsx"
import { Generation } from "../generations/generation.tsx"
import { NoActivity } from "../pedagogy-reports/show.tsx"

const t = scope(assistants, "teams.crm.assistants.card")

/** « Assistants » dans la fiche de l'école ; sans clé du modèle, la carte le dit et ne propose rien. */
export const AssistantsCard = ({ schoolPublicId, configured }: AssistantsModel) => (
  <Card title={t(".title")} icon="sparkles" heading="h3">
    {configured ? (
      <Assistants schoolPublicId={schoolPublicId} />
    ) : (
      <>
        <Badge>{t(".not_configured")}</Badge>
        <p className="mt-2 text-sm text-mute">{t(".not_configured_hint")}</p>
      </>
    )}
  </Card>
)

type Answer = { generation: GenerationModel } | { noActivity: true } | { refusal: string; busy: boolean }

function Assistants({ schoolPublicId }: { schoolPublicId: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const refused: ActionOptions<unknown>["onFailure"] = ({ status, errors }) =>
    errors.base?.[0] && setAnswer({ refusal: errors.base[0], busy: status === 409 })
  // La fiche se prépare dans la carte : la page ne se relit pas.
  const briefing = useAction<BriefingReply>({
    onSuccess: (reply) => {
      setAnswer(reply)
      return false
    },
    onFailure: refused,
  })
  // Le rapport prêt à lire a sa page ; un refus se dit dans la carte.
  const report = useAction<PedagogyReportReply>({
    top: true,
    onSuccess: (reply) => {
      if (!("noActivity" in reply)) return true
      setAnswer(reply)
      return false
    },
    onFailure: refused,
  })
  const school = `/teams/schools/${schoolPublicId}`
  const prepare = () => void briefing.run(`${school}/briefing`)
  return (
    <>
      <div className="flex flex-col gap-3">
        <Button variant="secondary" icon="sparkles" full aria-busy={briefing.pending || undefined} onClick={prepare}>
          {t(".briefing")}
        </Button>
        <ModalLink href={`${school}/dictation/new`} className="ui-button ui-button-secondary ui-button-md w-full">
          <Icon name="microphone" />
          {t(".dictation")}
        </ModalLink>
        <Button
          href={`${school}/pedagogy-reports`}
          variant="secondary"
          icon="document-chart-bar"
          full
          aria-busy={report.pending || undefined}
          onClick={(event) => {
            event.preventDefault()
            void report.run(`${school}/pedagogy-reports`)
          }}
        >
          {t(".pedagogy_report")}
        </Button>
      </div>
      <div id="school_crm_briefing" className="mt-4 block">
        {answer && "refusal" in answer ? (
          <p className={answer.busy ? "text-sm text-mute" : "text-sm text-error"} role={answer.busy ? "status" : "alert"}>
            {answer.refusal}
          </p>
        ) : (
          answer &&
          ("noActivity" in answer ? (
            <NoActivity />
          ) : (
            <Generation generation={answer.generation} onRetry={prepare}>
              {({ kind, ready }) => kind === "briefing" && ready && <Briefing {...ready} onRegenerate={prepare} />}
            </Generation>
          ))
        )}
      </div>
    </>
  )
}
