import type { RevisionCampaignsModel } from "#contracts/teams/revision-campaigns.ts"
import revisionCampaigns from "#i18n/generated/teams/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { joined, STATUS_TONES, shortAddress } from "../../revision-campaigns-helper.ts"

const t = scope(revisionCampaigns, "teams.revision_campaigns.index")

/** Les campagnes, la plus récente d'abord ; chaque ligne ouvre la sienne. */
export const RevisionCampaigns = ({ host, campaigns }: RevisionCampaignsModel) => (
  <Shell title={t(".page_title")}>
    <PageHeader title={t(".title")} subtitle={t(".subtitle")}>
      <Button href="/teams/revision-campaigns/new" icon="plus">
        {t(".new")}
      </Button>
    </PageHeader>
    {campaigns.length > 0 ? (
      <ul id="revision_campaigns" className="divide-y divide-line overflow-hidden rounded-card border border-line bg-white shadow-card">
        {campaigns.map(({ publicId, shortPath, status, notionName, courseName, levelName }) => (
          <li key={publicId} id={`revision_campaign_${publicId}`}>
            <A
              href={`/teams/revision-campaigns/${publicId}/edit`}
              className="flex min-h-tap items-center gap-3 px-4 py-3 transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-brand"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-ink">{shortAddress(host, shortPath)}</span>
                <span className="block truncate text-sm text-mute">
                  {notionName === null ? t(".notion_deleted") : joined(levelName, courseName, notionName)}
                </span>
              </span>
              <Badge tone={STATUS_TONES[status]} dot>
                {t(`teams.revision_campaigns.statuses.${status}`)}
              </Badge>
              <Icon name="chevron-right" variant="mini" size="sm" className="shrink-0 text-mute" />
            </A>
          </li>
        ))}
      </ul>
    ) : (
      <div id="revision_campaigns_empty" className="rounded-card border border-line bg-white shadow-card">
        <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="link" />
      </div>
    )}
  </Shell>
)
