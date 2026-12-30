import type { DeletionDue } from "#contracts/teams/deletion-requests.ts"
import deletionRequests from "#i18n/generated/teams/deletion_requests.ts"
import { l, scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"

const t = scope(deletionRequests, "teams.deletion_requests.due")

/** L'échéance d'une demande (réception + 30 jours) : ambre à 5 jours ou moins, « En retard » au-delà ; texte et couleur ensemble. */
export function Due({ dueOn, stage }: DeletionDue) {
  const date = l(dueOn, "due_short")
  if (stage === "late")
    return (
      <Badge tone="warning" size="sm" icon="exclamation-circle">
        {t(".late", { date })}
      </Badge>
    )
  return (
    <Badge tone={stage === "soon" ? "warning" : "neutral"} size="sm" icon="clock">
      {t(".before", { date })}
    </Badge>
  )
}
