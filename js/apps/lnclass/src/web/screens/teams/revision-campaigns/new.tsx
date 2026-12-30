import type { NewRevisionCampaignModel } from "#contracts/teams/revision-campaigns.ts"
import revisionCampaigns from "#i18n/generated/teams/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { ShortPathField } from "./short-path-field.tsx"

const t = scope(revisionCampaigns, "teams.revision_campaigns.new")
const { attributes } = revisionCampaigns.activemodel
const labels = attributes["dtos/catalog/revision_campaign_input"]
const LIST = "/teams/revision-campaigns"

/** Une campagne à préparer : une notion publiée, son adresse courte et le groupe WhatsApp. */
export const NewRevisionCampaign = ({ host, nextShortPath, notionGroups }: NewRevisionCampaignModel) => (
  <Shell title={t(".page_title")}>
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: LIST }} />
    <Card className="max-w-2xl">
      <ActionForm id="revision-campaign-form" className="space-y-5" action={LIST} scope="revision_campaign">
        {({ errors }) => (
          <>
            {errors.base?.[0] && (
              <p role="alert" className="text-sm font-medium text-error">
                {errors.base[0]}
              </p>
            )}
            <Field
              name="notion"
              as="select"
              label={labels.notion}
              required
              prompt={t(".notion_prompt")}
              choices={notionGroups.map(({ label, options }) => ({ label, choices: options }))}
              hint={notionGroups.length === 0 && t(".notion_none")}
            />
            <ShortPathField host={host} placeholder={nextShortPath} />
            <Field
              name="whatsapp_url"
              as="url"
              label={labels.whatsapp_url}
              required
              placeholder={t(".whatsapp_placeholder")}
              hint={t(".whatsapp_hint")}
              autoComplete="off"
            />
            <div className="flex justify-end">
              <Button type="submit" icon="check">
                {t(".submit")}
              </Button>
            </div>
          </>
        )}
      </ActionForm>
    </Card>
  </Shell>
)
