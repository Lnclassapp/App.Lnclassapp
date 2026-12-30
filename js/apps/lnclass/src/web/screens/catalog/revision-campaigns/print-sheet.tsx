import type { RevisionPrintModel } from "#contracts/catalog/revision-campaigns.ts"
import revisionCampaigns from "#i18n/generated/catalog/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Application } from "#web/layouts/application.tsx"
import { SheetStyles } from "../courses/sheets/styles.tsx"
import { Sheet } from "../revision-sheets/sheet.tsx"

const t = scope(revisionCampaigns, "catalog.revision_campaigns.print_sheet")

/** La notion complète, à imprimer et à partager avec le lien stable du groupe. */
export const PrintSheet = ({ notionName, sheet, groupUrl }: RevisionPrintModel) => (
  <Application title={notionName}>
    <meta name="robots" content="noindex" />
    <SheetStyles />
    <main className="mx-auto max-w-2xl space-y-4 px-gutter py-6">
      <h1 className="text-2xl font-medium">{notionName}</h1>
      <p className="print:hidden">{t(".instructions")}</p>
      <Sheet sheet={sheet} />
      <A href={groupUrl} preload={false} className="break-all text-sm underline">
        {groupUrl}
      </A>
    </main>
  </Application>
)
