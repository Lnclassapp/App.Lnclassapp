import type { RevisionCampaignModel } from "#contracts/catalog/revision-campaigns.ts"
import revisionCampaigns from "#i18n/generated/catalog/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Application } from "#web/layouts/application.tsx"
import { joined } from "../../revision-campaigns-helper.ts"
import { SheetStyles } from "../courses/sheets/styles.tsx"
import { PublicHeader } from "../public/header.tsx"
import { Sheet } from "../revision-sheets/sheet.tsx"

const t = scope(revisionCampaigns, "catalog.revision_campaigns.show")

/** La fiche d'une campagne, ouverte sans compte : la notion annoncée, son entraînement et le lien du groupe. */
export const RevisionCampaign = ({ shortPath, notionName, courseName, levelName, sheet, revisionAttempt }: RevisionCampaignModel) => (
  <Application title={notionName}>
    <meta name="robots" content="noindex" />
    <SheetStyles />
    <div className="flex min-h-screen flex-col bg-paper">
      <PublicHeader />
      <main id="revision_sheet" className="mx-auto w-full max-w-2xl flex-1 px-gutter py-8">
        <p className="text-sm text-mute">{joined(levelName, courseName)}</p>
        <h1 className="mt-1 font-display text-3xl leading-tight font-medium text-balance text-ink">{notionName}</h1>
        {sheet && (
          <div className="mt-6">
            <Sheet sheet={sheet} guest={{ campaignPath: shortPath, revisionAttempt }} />
          </div>
        )}
        <div className="mt-8 border-t border-line pt-5">
          <Button href={`/r/${shortPath}/groupe?from=sheet`} variant="secondary" icon="user-group" rel="nofollow" preload={false}>
            {t(".join_group")}
          </Button>
        </div>
      </main>
    </div>
  </Application>
)
