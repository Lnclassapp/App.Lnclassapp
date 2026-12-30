import { createElement } from "react"
import revisionCampaigns from "#i18n/generated/catalog/revision_campaigns.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"

const t = scope(revisionCampaigns, "catalog.revision_campaigns.contact")

/** Le lien d'impression, une fois le numéro donné ; jamais préchargé : l'ouvrir est mesuré. */
export const PrintLink = ({ campaignPath }: { campaignPath: string }) =>
  createElement(
    "turbo-frame",
    { id: `revision_contact_${campaignPath}` },
    <Button href={`/r/${campaignPath}/imprimer`} variant="secondary" icon="document-text" top preload={false}>
      {t(".print")}
    </Button>,
  )
