import { useEffect } from "react"
import type { SchoolFollowUpsModel } from "#contracts/teams/crm/follow-ups.ts"
import followUpTexts from "#i18n/generated/teams/crm/follow_ups.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { FollowUpItem } from "./follow-up.tsx"

const t = scope(followUpTexts, "teams.crm.follow_ups.school")

/** « Relances ouvertes » dans la fiche de l'école ; `reload` : celui du `Lazy` qui l'a chargé. */
export function SchoolFollowUps({ schoolPublicId, today, followUps, reload }: SchoolFollowUpsModel & { reload: () => void }) {
  useReloadOnRefresh(reload)
  return (
    <Card
      title={t(".title")}
      heading="h3"
      footer={
        <ModalLink href={`/teams/schools/${schoolPublicId}/follow-ups/new`} className="ui-button ui-button-secondary ui-button-md">
          <Icon name="plus" />
          {t(".new")}
        </ModalLink>
      }
    >
      {followUps.length === 0 ? (
        <EmptyState title={t(".empty")} icon="bell" />
      ) : (
        <ul className="divide-y divide-line">
          {followUps.map((row) => (
            <FollowUpItem key={row.publicId} row={row} today={today} />
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Après une écriture, la page est relue à la même adresse ; un bloc chargé après elle (`Lazy`) doit l'être aussi. */
export function useReloadOnRefresh(reload: () => void): void {
  const router = useMaybeRouter()
  useEffect(() => router?.subscribe("onResolved", ({ hrefChanged }) => void (hrefChanged || reload())), [router, reload])
}
