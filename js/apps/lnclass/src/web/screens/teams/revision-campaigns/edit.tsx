import { useState } from "react"
import type { EditRevisionCampaignModel } from "#contracts/teams/revision-campaigns.ts"
import revisionCampaigns from "#i18n/generated/teams/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { joined, STATUS_TONES, shortAddress } from "../../revision-campaigns-helper.ts"
import { ShortPathField } from "./short-path-field.tsx"

const t = scope(revisionCampaigns, "teams.revision_campaigns.edit")

/** Une campagne : son adresse courte, son groupe WhatsApp, sa publication. */
export function EditRevisionCampaign(campaign: EditRevisionCampaignModel) {
  const { publicId, shortPath, status, notionName, courseName, levelName, host, isPathEditable } = campaign
  // Publiée pendant la saisie : la page relue n'a plus de champ, sa raison reste affichée.
  const [frozen, setFrozen] = useState<string | null>(null)
  const forget = () => setFrozen(null)
  const path = `/teams/revision-campaigns/${publicId}`
  const isActive = status === "active"
  const title = notionName ?? t(".notion_deleted")
  return (
    <Shell title={title}>
      <PageHeader title={title} subtitle={joined(levelName, courseName)} back={{ label: t(".back"), href: "/teams/revision-campaigns" }}>
        <Badge tone={STATUS_TONES[status]} dot>
          {t(`teams.revision_campaigns.statuses.${status}`)}
        </Badge>
      </PageHeader>

      <div className="max-w-2xl space-y-5">
        <Card title={t(".short_address")} id="revision_campaign_short_address">
          {isPathEditable ? (
            <ActionForm
              action={path}
              method="patch"
              scope="revision_campaign"
              values={{ short_path: shortPath }}
              className="space-y-4"
              onFailure={({ errors }) => setFrozen(errors.short_path?.[0] ?? null)}
            >
              <ShortPathField host={host} />
              <div className="flex justify-end">
                <Button type="submit" variant="secondary">
                  {t(".save_path")}
                </Button>
              </div>
            </ActionForm>
          ) : (
            <>
              <p className="break-all font-medium text-ink">{shortAddress(host, shortPath)}</p>
              <p className="mt-1 text-sm text-mute">{t(".path_frozen")}</p>
              {frozen && (
                <p
                  id="revision_campaign_short_path_error"
                  role="alert"
                  className="mt-2 flex items-center gap-1.5 text-sm font-medium text-error"
                >
                  <Icon name="exclamation-circle" variant="mini" size="sm" />
                  {frozen}
                </p>
              )}
              <div className="mt-4">
                <CopyButton text={campaign.url} copied={t(".copied")}>
                  {t(".copy_link")}
                </CopyButton>
              </div>
            </>
          )}
        </Card>

        <Card title={t(".whatsapp")} id="revision_campaign_whatsapp">
          <p className="text-sm text-mute">{t(".active_group")}</p>
          <p className="mt-1 break-all font-medium text-ink">{campaign.destinationUrl}</p>
          <ActionForm action={`${path}/whatsapp`} method="patch" scope="revision_campaign" className="mt-4 space-y-4" onSubmit={forget}>
            <Field
              name="whatsapp_url"
              as="url"
              required
              label={t(".new_invite")}
              placeholder={t(".whatsapp_placeholder")}
              hint={t(".replace_hint")}
              autoComplete="off"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="secondary" icon="arrow-path">
                {t(".replace")}
              </Button>
            </div>
          </ActionForm>
        </Card>

        <Card title={t(".publication")} id="revision_campaign_publication">
          <p className="text-sm text-mute">{t(`.publication_${status}`)}</p>
          <ActionForm
            action={`${path}/${isActive ? "close" : "publish"}`}
            method="patch"
            className="mt-4 flex justify-end"
            onSubmit={forget}
          >
            {isActive ? (
              <Button type="submit" variant="secondary" icon="lock-closed">
                {t(".close")}
              </Button>
            ) : (
              <Button type="submit" icon="globe-alt">
                {t(status === "draft" ? ".publish" : ".reopen")}
              </Button>
            )}
          </ActionForm>
        </Card>
      </div>
    </Shell>
  )
}
