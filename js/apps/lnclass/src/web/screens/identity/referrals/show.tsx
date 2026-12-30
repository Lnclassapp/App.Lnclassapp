import type { ReferralModel } from "#contracts/identity/referrals.ts"
import referrals from "#i18n/generated/identity/referrals.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Invite } from "./invite.tsx"
import { Sponsor } from "./sponsor.tsx"

const t = scope(referrals, "identity.referrals.show")

/** « Inviter un collègue » : deux liens, un par façon d'inviter ; sans établissement actif, un état vide. */
export const Referrals = ({ invite }: ReferralModel) => (
  <Shell title={t(".page_title")} navKey="classrooms">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: "/teachers" }} />
    <div className="flex max-w-3xl flex-col gap-6">
      {invite ? (
        <>
          <Invite invite={invite} />
          <Sponsor link={invite.sponsorLink} />
        </>
      ) : (
        <EmptyState title={t(".closed_title")} description={t(".closed_description")} icon="user-plus" />
      )}
    </div>
  </Shell>
)
