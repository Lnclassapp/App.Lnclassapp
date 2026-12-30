import { Stage } from "@lnclass/domain/crm/entities/stage"
import type { ReactNode } from "react"
import type { StageModel } from "#contracts/teams/crm/stages.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import stages from "#i18n/generated/teams/crm/stages.ts"
import { scope } from "#i18n/index.ts"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { useReloadOnRefresh } from "../follow-ups/school.tsx"
import { OwnerForm } from "../owners/form.tsx"
import { StageForm } from "./form.tsx"

const t = scope(stages, "teams.crm.stages.stage")
const label = scope(common, "teams.crm.common")
const TONES = common.teams.crm.common.stage_tones as Record<StageModel["stage"], BadgeTone>

/** « Étape et responsable », et ses deux fenêtres. */
export function StageCard({ reload, ...model }: StageModel & { reload: () => void }) {
  useReloadOnRefresh(reload)
  const { stage, ownerName, ownerUnavailable, values } = model
  return (
    <Card
      title={t(".title")}
      heading="h3"
      footer={
        <div className="flex flex-wrap gap-3">
          <Change id="crm-stage-modal" title={t(".change_stage")} form="crm-stage-form">
            <StageForm {...model} />
          </Change>
          <Change id="crm-owner-modal" title={t(".change_owner")} form="crm-owner-form">
            <OwnerForm {...model} />
          </Change>
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={TONES[stage]}>{label(`.stages.${stage}`)}</Badge>
        {Stage.isComputed(stage) && <InfoTip label={t(".computed_label")}>{t(".computed_tip")}</InfoTip>}
      </div>
      {stage === "lost" && values.lost_reason && (
        <p className="mt-1 text-sm text-mute">{t(".lost_reason", { reason: label(`.lost_reasons.${values.lost_reason}`) })}</p>
      )}
      <p className="mt-4 text-sm">
        <span className="text-mute">{t(".owner")}</span>{" "}
        {ownerName === null ? <span className="text-mute">{t(".no_owner")}</span> : <span className="font-medium">{ownerName}</span>}{" "}
        {ownerUnavailable && (
          <Badge tone="warning" size="sm">
            {t(".owner_unavailable")}
          </Badge>
        )}
      </p>
    </Card>
  )
}

const Change = ({ id, title, form, children }: { id: string; title: string; form: string; children: ReactNode }) => (
  <Modal
    id={id}
    title={title}
    size="sm"
    trigger={title}
    footer={
      <>
        <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
        <Button type="submit" form={form} icon="check">
          {t(".submit")}
        </Button>
      </>
    }
  >
    {children}
  </Modal>
)
